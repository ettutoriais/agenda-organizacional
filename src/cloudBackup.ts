/**
 * Integração direta com Google Drive (SEM Google Agenda) usando Google Identity Services (OAuth 2.0)
 * Salva backups completos numerados (SmartAgenda_backup_00001_YYYY-MM-DD_HH-mm.json)
 * na pasta privada appDataFolder do Google Drive da conta conectada.
 */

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
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/userinfo.email';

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
          error_callback?: (err: { message?: string }) => void;
        }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
      };
    };
  };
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

export async function signInGoogleDrive(clientId: string, silent = false): Promise<GoogleDriveSession> {
  const trimmedId = clientId.trim();
  if (!trimmedId) {
    throw new Error('Configure o Client ID gratuito do Google Cloud no menu Backup & Nuvem para conectar ao Google Drive.');
  }

  const g = (window as GisWindow).google;
  if (!g?.accounts?.oauth2?.initTokenClient) {
    throw new Error('Serviço de login do Google indisponível offline. Verifique sua conexão com a internet.');
  }

  return new Promise((resolve, reject) => {
    const client = g.accounts!.oauth2!.initTokenClient({
      client_id: trimmedId,
      scope: DRIVE_SCOPE,
      prompt: silent ? '' : 'select_account',
      callback: async (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'Login com Google cancelado.'));
          return;
        }
        const email = await fetchGoogleUserEmail(resp.access_token);
        const session: GoogleDriveSession = {
          accessToken: resp.access_token,
          email: email || 'Conta Google conectada',
          expiresAt: Date.now() + Number(resp.expires_in || 3500) * 1000,
        };
        saveDriveSession(session);
        resolve(session);
      },
      error_callback: (err) => {
        reject(new Error(err?.message || 'Não foi possível concluir o login Google.'));
      },
    });
    client.requestAccessToken({ prompt: silent ? '' : 'select_account' });
  });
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

  // Ordena sempre pelo número sequencial mais alto primeiro, depois data/hora mais recente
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
