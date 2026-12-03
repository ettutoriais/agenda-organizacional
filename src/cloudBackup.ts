import { OAUTH_REDIRECT_URI } from './types';
import {
  consumePendingNativeOAuth,
  isNativeAndroidApp,
  openExternalBrowserUrl,
  setNativeOAuthListener,
} from './nativeAlarm';

export type GoogleDriveSession = {
  accessToken: string;
  email: string;
  expiresAt: number;
};

export type DriveBackupFile = {
  id: string;
  name: string;
  modifiedTime: string;
  size?: string;
  sequence: number;
};

const SESSION_KEY = 'smart-agenda-gdrive-session';
const DRIVE_SCOPE =
  'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/userinfo.email';

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
}

interface GisWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          prompt?: string;
          callback: (resp: GisTokenResponse) => void;
          error_callback?: (err: { type?: string; message?: string }) => void;
        }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
      };
    };
  };
}

let activeCancelFn: (() => void) | null = null;

export function cancelActiveGoogleSignIn(): void {
  if (activeCancelFn) {
    const fn = activeCancelFn;
    activeCancelFn = null;
    fn();
  }
}

export function getSavedDriveSession(): GoogleDriveSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GoogleDriveSession;
    if (!parsed.accessToken || Date.now() >= parsed.expiresAt - 60000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearSavedDriveSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignora
  }
}

function saveDriveSession(session: GoogleDriveSession): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignora
  }
}

export function parseBackupSequence(fileName: string): number {
  const m = fileName.match(/backup_(\d+)/i);
  return m ? Number.parseInt(m[1], 10) : 0;
}

async function fetchGoogleUserEmail(accessToken: string): Promise<string> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return '';
    const json = (await res.json()) as { email?: string };
    return json.email || '';
  } catch {
    return '';
  }
}

export async function processOAuthFragment(fragment: string): Promise<GoogleDriveSession | null> {
  const clean = fragment.replace(/^#/, '').replace(/^\?/, '').trim();
  if (!clean) return null;
  const params = new URLSearchParams(clean);
  const error = params.get('error');
  if (error) {
    throw new Error(
      error === 'access_denied'
        ? 'Permissão negada na tela do Google.'
        : `Erro no login do Google: ${error}`
    );
  }
  const accessToken = params.get('access_token');
  if (!accessToken) return null;
  const expiresIn = Number(params.get('expires_in') || 3500);
  const email = await fetchGoogleUserEmail(accessToken);
  const session: GoogleDriveSession = {
    accessToken,
    email: email || 'Conta Google conectada',
    expiresAt: Date.now() + expiresIn * 1000,
  };
  saveDriveSession(session);
  return session;
}

/** Caso o Android tenha recarregado o app durante o login no Chrome, recupera o token pendente */
export async function checkPendingNativeOAuthSession(): Promise<GoogleDriveSession | null> {
  if (!isNativeAndroidApp()) return null;
  const frag = await consumePendingNativeOAuth();
  if (!frag) return null;
  return processOAuthFragment(frag);
}

/**
 * Fluxo nativo para APK Android:
 * Abre o Chrome real do celular -> redireciona para docs/oauth-callback.html no GitHub Pages ->
 * devolve automaticamente para smartagenda://oauth-callback dentro do app (ZERO tela branca).
 */
async function signInNativeAndroidOAuth(clientId: string): Promise<GoogleDriveSession> {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: OAUTH_REDIRECT_URI,
    response_type: 'token',
    scope: DRIVE_SCOPE,
    prompt: 'select_account',
    include_granted_scopes: 'true',
  });
  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;

  return new Promise<GoogleDriveSession>((resolve, reject) => {
    let settled = false;
    let resumeTimer: number | null = null;
    let hardTimeout: number | null = null;

    const cleanup = () => {
      if (resumeTimer) window.clearTimeout(resumeTimer);
      if (hardTimeout) window.clearTimeout(hardTimeout);
      setNativeOAuthListener(undefined);
      document.removeEventListener('visibilitychange', onVisibilityReturn);
      activeCancelFn = null;
    };

    const finishOk = (session: GoogleDriveSession) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(session);
    };

    const finishErr = (msg: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(msg));
    };

    activeCancelFn = () => finishErr('Login cancelado.');

    const handleFragment = async (frag: string) => {
      if (settled || !frag) return;
      try {
        const session = await processOAuthFragment(frag);
        if (session) finishOk(session);
        else finishErr('O Google não retornou o token de acesso.');
      } catch (err) {
        finishErr(err instanceof Error ? err.message : 'Erro ao concluir login do Google.');
      }
    };

    setNativeOAuthListener((frag) => {
      void handleFragment(frag);
    });

    // Quando o usuário volta do Chrome para o Smart Agenda: verifica se há token pendente; se voltou sem logar, libera a tela em 2.5s!
    const onVisibilityReturn = () => {
      if (document.visibilityState !== 'visible' || settled) return;
      void consumePendingNativeOAuth().then((frag) => {
        if (frag) {
          void handleFragment(frag);
        } else {
          if (resumeTimer) window.clearTimeout(resumeTimer);
          resumeTimer = window.setTimeout(() => {
            if (!settled) {
              finishErr('Login não concluído. Toque em Entrar novamente quando quiser conectar.');
            }
          }, 2800);
        }
      });
    };

    document.addEventListener('visibilitychange', onVisibilityReturn);
    hardTimeout = window.setTimeout(() => {
      finishErr('Tempo limite do login expirado. Tente novamente.');
    }, 120000);

    void openExternalBrowserUrl(authUrl).then((opened) => {
      if (!opened) finishErr('Não foi possível abrir o navegador para o login do Google.');
    });
  });
}

/** Fluxo Web (PC localhost:5173) com proteção contra travamento caso o pop-up seja fechado */
async function signInWebGis(clientId: string, silent: boolean): Promise<GoogleDriveSession> {
  const g = (window as GisWindow).google;
  if (!g?.accounts?.oauth2?.initTokenClient) {
    throw new Error('Serviço de login do Google indisponível offline. Verifique sua conexão.');
  }

  return new Promise<GoogleDriveSession>((resolve, reject) => {
    let settled = false;
    let hardTimeout: number | null = null;

    const cleanup = () => {
      if (hardTimeout) window.clearTimeout(hardTimeout);
      activeCancelFn = null;
    };

    const finishOk = (session: GoogleDriveSession) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(session);
    };

    const finishErr = (msg: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(msg));
    };

    activeCancelFn = () => finishErr('Login cancelado.');
    hardTimeout = window.setTimeout(() => {
      finishErr('Tempo limite do login expirado.');
    }, 90000);

    const client = g.accounts!.oauth2!.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      prompt: silent ? '' : 'select_account',
      callback: async (resp) => {
        if (resp.error || !resp.access_token) {
          finishErr(resp.error || 'Login com Google cancelado.');
          return;
        }
        const email = await fetchGoogleUserEmail(resp.access_token);
        const session: GoogleDriveSession = {
          accessToken: resp.access_token,
          email: email || 'Conta Google conectada',
          expiresAt: Date.now() + Number(resp.expires_in || 3500) * 1000,
        };
        saveDriveSession(session);
        finishOk(session);
      },
      error_callback: (err) => {
        finishErr(
          err?.type === 'popup_closed'
            ? 'Janela de login fechada antes de concluir.'
            : err?.message || 'Não foi possível concluir o login Google.'
        );
      },
    });
    client.requestAccessToken({ prompt: silent ? '' : 'select_account' });
  });
}

export async function signInGoogleDrive(clientId: string, silent = false): Promise<GoogleDriveSession> {
  const trimmedId = clientId.trim();
  if (!trimmedId) {
    throw new Error('Client ID do Google Cloud não encontrado.');
  }

  if (isNativeAndroidApp()) {
    return signInNativeAndroidOAuth(trimmedId);
  }
  return signInWebGis(trimmedId, silent);
}

export async function ensureDriveSession(clientId: string): Promise<GoogleDriveSession> {
  const existing = getSavedDriveSession();
  if (existing) return existing;
  return signInGoogleDrive(clientId, false);
}

export async function uploadFullDriveBackup(
  accessToken: string,
  fileName: string,
  jsonContent: string
): Promise<{ id: string; name: string }> {
  const boundary = 'smart_agenda_boundary_' + Date.now();
  const metadata = JSON.stringify({
    name: fileName,
    parents: ['appDataFolder'],
    mimeType: 'application/json',
  });

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${jsonContent}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!res.ok) {
    if (res.status === 401) clearSavedDriveSession();
    throw new Error(`Falha ao enviar backup para o Google Drive (HTTP ${res.status}).`);
  }
  return (await res.json()) as { id: string; name: string };
}

export async function listDriveBackups(accessToken: string): Promise<DriveBackupFile[]> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    fields: 'files(id,name,modifiedTime,size)',
    orderBy: 'modifiedTime desc',
    pageSize: '50',
    q: "name contains 'SmartAgenda_backup_' and trashed = false",
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    if (res.status === 401) clearSavedDriveSession();
    throw new Error(`Falha ao listar backups no Google Drive (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { files?: Omit<DriveBackupFile, 'sequence'>[] };
  const list = (data.files ?? []).map((f) => ({
    ...f,
    sequence: parseBackupSequence(f.name),
  }));

  list.sort((a, b) => {
    if (b.sequence !== a.sequence) return b.sequence - a.sequence;
    return (b.modifiedTime || '').localeCompare(a.modifiedTime || '');
  });

  return list;
}

export async function downloadLatestDriveBackup(
  accessToken: string
): Promise<{ file: DriveBackupFile; rawText: string }> {
  const backups = await listDriveBackups(accessToken);
  if (backups.length === 0) {
    throw new Error('Nenhum backup do Smart Agenda foi encontrado nesta conta do Google Drive.');
  }
  const latest = backups[0];
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(latest.id)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Erro ao baixar backup ${latest.name} (HTTP ${res.status}).`);
  }
  return { file: latest, rawText: await res.text() };
}
