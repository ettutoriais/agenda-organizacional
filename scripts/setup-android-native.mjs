import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidDir = path.join(root, 'android');
const appDir = path.join(androidDir, 'app');
const pkgPath = path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

const PACKAGE_NAME = 'com.ettutoriais.agenda';
const JAVA_DIR = path.join(appDir, 'src', 'main', 'java', ...PACKAGE_NAME.split('.'));
const RES_DIR = path.join(appDir, 'src', 'main', 'res');
const MANIFEST_PATH = path.join(appDir, 'src', 'main', 'AndroidManifest.xml');
const BUILD_GRADLE_PATH = path.join(appDir, 'build.gradle');
const STRINGS_XML_PATH = path.join(RES_DIR, 'values', 'strings.xml');

if (!fs.existsSync(androidDir)) {
  console.error('Pasta android/ não encontrada. Execute "npx cap add android" primeiro.');
  process.exit(1);
}

fs.mkdirSync(JAVA_DIR, { recursive: true });

// 1. Atualizar nome do aplicativo em strings.xml para "Smart Agenda"
if (fs.existsSync(STRINGS_XML_PATH)) {
  let stringsXml = fs.readFileSync(STRINGS_XML_PATH, 'utf8');
  stringsXml = stringsXml.replace(/<string name="app_name">[^<]*<\/string>/, '<string name="app_name">Smart Agenda</string>');
  stringsXml = stringsXml.replace(/<string name="title_activity_main">[^<]*<\/string>/, '<string name="title_activity_main">Smart Agenda</string>');
  fs.writeFileSync(STRINGS_XML_PATH, stringsXml, 'utf8');
}

// 2. Atualizar versionCode, versionName e assinatura Release no build.gradle
if (fs.existsSync(BUILD_GRADLE_PATH)) {
  let gradle = fs.readFileSync(BUILD_GRADLE_PATH, 'utf8');
  const vCode = Number(pkg.androidVersionCode || 5);
  const vName = String(pkg.version || '4.0.0');
  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${vCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${vName}"`);

  if (!gradle.includes('agenda-org-release-signing')) {
    gradle += `
// agenda-org-release-signing
android {
    signingConfigs {
        release {
            def ksPath = System.getenv("KEYSTORE_PATH")
            if (ksPath != null && new File(ksPath).exists()) {
                storeFile file(ksPath)
                storePassword System.getenv("KEYSTORE_PASS") ?: "AgendaOrgET2026"
                keyAlias System.getenv("KEY_ALIAS") ?: "agendaorg"
                keyPassword System.getenv("KEYSTORE_PASS") ?: "AgendaOrgET2026"
            }
        }
    }
    buildTypes {
        release {
            def ksPath = System.getenv("KEYSTORE_PATH")
            if (ksPath != null && new File(ksPath).exists()) {
                signingConfig signingConfigs.release
            }
            minifyEnabled false
            shrinkResources false
        }
    }
}
`;
  }
  fs.writeFileSync(BUILD_GRADLE_PATH, gradle, 'utf8');
  console.log(`build.gradle atualizado: versionCode=${vCode}, versionName=${vName}`);
}

// 3. Copiar ícones verde musgo com calendário branco
const iconSrcDir = path.join(root, 'android-assets', 'icons');
const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
for (const d of densities) {
  const targetDir = path.join(RES_DIR, `mipmap-${d}`);
  fs.mkdirSync(targetDir, { recursive: true });
  const sqSrc = path.join(iconSrcDir, `ic_launcher_${d}.png`);
  const rdSrc = path.join(iconSrcDir, `ic_launcher_round_${d}.png`);
  if (fs.existsSync(sqSrc)) {
    fs.copyFileSync(sqSrc, path.join(targetDir, 'ic_launcher.png'));
    fs.copyFileSync(sqSrc, path.join(targetDir, 'ic_launcher_foreground.png'));
  }
  if (fs.existsSync(rdSrc)) {
    fs.copyFileSync(rdSrc, path.join(targetDir, 'ic_launcher_round.png'));
  }
}
const anyDpiDir = path.join(RES_DIR, 'mipmap-anydpi-v26');
if (fs.existsSync(anyDpiDir)) {
  fs.rmSync(anyDpiDir, { recursive: true, force: true });
}

// 4. Configurar AndroidManifest.xml com permissões completas (Alarme Foreground + Overlay + Mídia + Localização + Backup 02h)
let manifest = fs.readFileSync(MANIFEST_PATH, 'utf8');
const requiredPermissions = [
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_EXACT_ALARM',
  'android.permission.WAKE_LOCK',
  'android.permission.USE_FULL_SCREEN_INTENT',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.VIBRATE',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.CAMERA',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_FINE_LOCATION',
];

for (const perm of requiredPermissions) {
  if (!manifest.includes(perm)) {
    manifest = manifest.replace(
      '<application',
      `    <uses-permission android:name="${perm}" />\n\n    <application`
    );
  }
}

const nativeComponentsXml = `
        <activity
            android:name=".AlarmActivity"
            android:exported="false"
            android:launchMode="singleInstance"
            android:excludeFromRecents="true"
            android:showWhenLocked="true"
            android:turnScreenOn="true"
            android:theme="@android:style/Theme.DeviceDefault.NoActionBar.Fullscreen" />

        <service
            android:name=".AlarmForegroundService"
            android:exported="false"
            android:foregroundServiceType="mediaPlayback" />

        <receiver
            android:name=".AlarmReceiver"
            android:exported="false" />

        <receiver
            android:name=".DailyBackupReceiver"
            android:exported="false" />

        <receiver
            android:name=".BootReceiver"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.LOCKED_BOOT_COMPLETED" />
            </intent-filter>
        </receiver>
`;

if (!manifest.includes('android:name=".AlarmForegroundService"')) {
  manifest = manifest.replace('</application>', `${nativeComponentsXml}\n    </application>`);
}

const oauthIntentFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="smartagenda" android:host="oauth-callback" />
            </intent-filter>`;

if (!manifest.includes('android:scheme="smartagenda"')) {
  manifest = manifest.replace(
    '</intent-filter>',
    `</intent-filter>${oauthIntentFilter}`
  );
}

if (manifest.includes('android:allowBackup="true"')) {
  manifest = manifest.replace('android:allowBackup="true"', 'android:allowBackup="false"');
} else if (!manifest.includes('android:allowBackup=')) {
  manifest = manifest.replace('<application', '<application android:allowBackup="false"');
}

fs.writeFileSync(MANIFEST_PATH, manifest, 'utf8');

// 5. AlarmForegroundService.java (Toca o alarme IMEDIATAMENTE em ForegroundService + abre AlarmActivity por cima de tudo!)
const alarmServiceJava = `package ${PACKAGE_NAME};

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;

public class AlarmForegroundService extends Service {
    public static final String CHANNEL_ID = "smart_agenda_alarm_fg";
    public static final String ACTION_STOP = "com.ettutoriais.agenda.ACTION_STOP_ALARM";

    private MediaPlayer mediaPlayer;
    private Vibrator vibrator;
    private PowerManager.WakeLock wakeLock;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopAlarmAndSelf();
            return START_NOT_STICKY;
        }

        String title = intent != null ? intent.getStringExtra("title") : null;
        String subtitle = intent != null ? intent.getStringExtra("subtitle") : null;
        int requestCode = intent != null ? intent.getIntExtra("requestCode", 1001) : 1001;
        if (title == null || title.isEmpty()) title = "Evento Agendado";
        if (subtitle == null || subtitle.isEmpty()) subtitle = "Smart Agenda · by: ET Tutoriais";

        acquireWakeLock();

        Intent fullScreenIntent = new Intent(this, AlarmActivity.class);
        fullScreenIntent.putExtra("title", title);
        fullScreenIntent.putExtra("subtitle", subtitle);
        fullScreenIntent.putExtra("requestCode", requestCode);
        fullScreenIntent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK |
            Intent.FLAG_ACTIVITY_CLEAR_TOP |
            Intent.FLAG_ACTIVITY_SINGLE_TOP
        );

        PendingIntent fullScreenPending = PendingIntent.getActivity(
            this,
            requestCode,
            fullScreenIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent stopIntent = new Intent(this, AlarmForegroundService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getService(
            this,
            requestCode + 50000,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "Despertador Smart Agenda",
                NotificationManager.IMPORTANCE_HIGH
            );
            ch.setBypassDnd(true);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            ch.setSound(null, null);
            nm.createNotificationChannel(ch);
        }

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        builder
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(subtitle)
            .setCategory(Notification.CATEGORY_ALARM)
            .setPriority(Notification.PRIORITY_MAX)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setFullScreenIntent(fullScreenPending, true)
            .setContentIntent(fullScreenPending)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "DESLIGAR", stopPending);

        Notification notification = builder.build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(requestCode, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(requestCode, notification);
        }

        startAlarmSoundAndVibration();

        try {
            startActivity(fullScreenIntent);
        } catch (Exception ignored) {}

        return START_NOT_STICKY;
    }

    private void acquireWakeLock() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && wakeLock == null) {
                wakeLock = pm.newWakeLock(
                    PowerManager.PARTIAL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP | PowerManager.ON_AFTER_RELEASE,
                    "SmartAgenda::AlarmFgWakeLock"
                );
                wakeLock.acquire(5 * 60 * 1000L);
            }
        } catch (Exception ignored) {}
    }

    private void startAlarmSoundAndVibration() {
        stopSoundOnly();
        try {
            AudioManager audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (audioManager != null) {
                int maxVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM);
                int currVol = audioManager.getStreamVolume(AudioManager.STREAM_ALARM);
                if (currVol < maxVol / 2) {
                    audioManager.setStreamVolume(AudioManager.STREAM_ALARM, Math.max(1, (int) (maxVol * 0.85)), 0);
                }
            }
            Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (alarmUri == null) alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            mediaPlayer = new MediaPlayer();
            mediaPlayer.setDataSource(this, alarmUri);
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            mediaPlayer.setAudioAttributes(attrs);
            mediaPlayer.setLooping(true);
            mediaPlayer.prepare();
            mediaPlayer.start();
        } catch (Exception ignored) {}

        try {
            vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator != null && vibrator.hasVibrator()) {
                long[] pattern = new long[]{0, 600, 400, 600, 400};
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    AudioAttributes vibAttrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .build();
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0), vibAttrs);
                } else {
                    vibrator.vibrate(pattern, 0);
                }
            }
        } catch (Exception ignored) {}
    }

    private void stopSoundOnly() {
        try {
            if (mediaPlayer != null) {
                if (mediaPlayer.isPlaying()) mediaPlayer.stop();
                mediaPlayer.release();
                mediaPlayer = null;
            }
        } catch (Exception ignored) {}
        try {
            if (vibrator != null) vibrator.cancel();
        } catch (Exception ignored) {}
    }

    private void stopAlarmAndSelf() {
        stopSoundOnly();
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
                wakeLock = null;
            }
        } catch (Exception ignored) {}
        stopForeground(true);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        stopSoundOnly();
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Exception ignored) {}
        super.onDestroy();
    }
}
`;
fs.writeFileSync(path.join(JAVA_DIR, 'AlarmForegroundService.java'), alarmServiceJava, 'utf8');

// 6. AlarmActivity.java (Tela Cheia sobre bloqueio e qualquer app)
const alarmActivityJava = `package ${PACKAGE_NAME};

import android.app.Activity;
import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class AlarmActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null) km.requestDismissKeyguard(this, null);
        }
        getWindow().addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
            WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON |
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
            WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        );

        String title = getIntent().getStringExtra("title");
        String subtitle = getIntent().getStringExtra("subtitle");
        int requestCode = getIntent().getIntExtra("requestCode", 1001);
        if (title == null || title.isEmpty()) title = "Evento Agendado";
        if (subtitle == null || subtitle.isEmpty()) subtitle = "Smart Agenda · by: ET Tutoriais";

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#080B10"));
        root.setPadding(64, 96, 64, 96);

        TextView badge = new TextView(this);
        badge.setText("ALARME · SMART AGENDA");
        badge.setTextColor(Color.parseColor("#B9DC74"));
        badge.setTextSize(12f);
        badge.setLetterSpacing(0.14f);
        badge.setGravity(Gravity.CENTER);
        root.addView(badge);

        TextView titleView = new TextView(this);
        titleView.setText(title);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(28f);
        titleView.setGravity(Gravity.CENTER);
        titleView.setPadding(0, 32, 0, 16);
        root.addView(titleView);

        TextView subView = new TextView(this);
        subView.setText(subtitle);
        subView.setTextColor(Color.parseColor("#B5BFCE"));
        subView.setTextSize(15f);
        subView.setGravity(Gravity.CENTER);
        subView.setPadding(0, 0, 0, 72);
        root.addView(subView);

        GradientDrawable stopBg = new GradientDrawable();
        stopBg.setColor(Color.parseColor("#4A5D23"));
        stopBg.setCornerRadius(44f);
        stopBg.setStroke(2, Color.parseColor("#B9DC74"));

        Button stopBtn = new Button(this);
        stopBtn.setText("DESLIGAR ALARME");
        stopBtn.setTextColor(Color.WHITE);
        stopBtn.setTextSize(16f);
        stopBtn.setBackground(stopBg);
        stopBtn.setPadding(64, 36, 64, 36);
        stopBtn.setOnClickListener(v -> {
            stopAlarmService(requestCode);
            finish();
        });
        root.addView(stopBtn);

        LinearLayout.LayoutParams snoozeLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        snoozeLp.topMargin = 32;

        GradientDrawable snoozeBg = new GradientDrawable();
        snoozeBg.setColor(Color.parseColor("#1D2430"));
        snoozeBg.setCornerRadius(40f);
        snoozeBg.setStroke(2, Color.parseColor("#445066"));

        String finalTitle = title;
        String finalSub = subtitle;
        Button snoozeBtn = new Button(this);
        snoozeBtn.setText("SONECA 5 MINUTOS");
        snoozeBtn.setTextColor(Color.parseColor("#E2E8F0"));
        snoozeBtn.setTextSize(14f);
        snoozeBtn.setBackground(snoozeBg);
        snoozeBtn.setPadding(52, 28, 52, 28);
        snoozeBtn.setLayoutParams(snoozeLp);
        snoozeBtn.setOnClickListener(v -> {
            stopAlarmService(requestCode);
            scheduleSnooze(finalTitle, finalSub, requestCode);
            finish();
        });
        root.addView(snoozeBtn);

        setContentView(root);
    }

    private void stopAlarmService(int requestCode) {
        Intent stop = new Intent(this, AlarmForegroundService.class);
        stop.setAction(AlarmForegroundService.ACTION_STOP);
        startService(stop);
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(requestCode);
    }

    private void scheduleSnooze(String title, String subtitle, int requestCode) {
        AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long triggerAt = System.currentTimeMillis() + 5 * 60 * 1000L;
        Intent intent = new Intent(this, AlarmReceiver.class);
        intent.putExtra("title", title);
        intent.putExtra("subtitle", subtitle + " (Soneca)");
        intent.putExtra("requestCode", requestCode);
        PendingIntent pi = PendingIntent.getBroadcast(
            this,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        AlarmManager.AlarmClockInfo info = new AlarmManager.AlarmClockInfo(triggerAt, pi);
        am.setAlarmClock(info, pi);
    }
}
`;
fs.writeFileSync(path.join(JAVA_DIR, 'AlarmActivity.java'), alarmActivityJava, 'utf8');

// 7. AlarmReceiver.java (Inicia AlarmForegroundService imediatamente!)
const alarmReceiverJava = `package ${PACKAGE_NAME};

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Intent serviceIntent = new Intent(context, AlarmForegroundService.class);
        serviceIntent.putExtra("title", intent.getStringExtra("title"));
        serviceIntent.putExtra("subtitle", intent.getStringExtra("subtitle"));
        serviceIntent.putExtra("requestCode", intent.getIntExtra("requestCode", 1001));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(serviceIntent);
        } else {
            context.startService(serviceIntent);
        }
    }
}
`;
fs.writeFileSync(path.join(JAVA_DIR, 'AlarmReceiver.java'), alarmReceiverJava, 'utf8');

// 8. DailyBackupReceiver.java (Dispara toda madrugada às 02:00 e reagenda para o dia seguinte)
const dailyBackupReceiverJava = `package ${PACKAGE_NAME};

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.util.Calendar;

public class DailyBackupReceiver extends BroadcastReceiver {
    public static final int BACKUP_REQ_CODE = 202602;
    public static final String BACKUP_PREFS = "smart_agenda_backup_prefs";

    @Override
    public void onReceive(Context context, Intent intent) {
        SharedPreferences prefs = context.getSharedPreferences(BACKUP_PREFS, Context.MODE_PRIVATE);
        prefs.edit().putLong("pendingBackupTriggerAt", System.currentTimeMillis()).apply();
        if (prefs.getBoolean("autoBackupEnabled", false)) {
            scheduleNext2AM(context);
        }
    }

    public static void scheduleNext2AM(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, 2);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis() + 60000L) {
            cal.add(Calendar.DAY_OF_MONTH, 1);
        }
        Intent intent = new Intent(context, DailyBackupReceiver.class);
        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            BACKUP_REQ_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        try {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), pi);
        } catch (Exception ignored) {
            am.set(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), pi);
        }
    }

    public static void cancelScheduled(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(context, DailyBackupReceiver.class);
        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            BACKUP_REQ_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        am.cancel(pi);
    }
}
`;
fs.writeFileSync(path.join(JAVA_DIR, 'DailyBackupReceiver.java'), dailyBackupReceiverJava, 'utf8');

// 9. BootReceiver.java (Reagenda todos os alarmes + backup 02:00 após reiniciar o celular)
const bootReceiverJava = `package ${PACKAGE_NAME};

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import org.json.JSONObject;
import java.util.Map;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        SharedPreferences prefs = context.getSharedPreferences(SystemAlarmPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am != null) {
            long now = System.currentTimeMillis();
            Map<String, ?> all = prefs.getAll();
            for (Map.Entry<String, ?> item : all.entrySet()) {
                try {
                    JSONObject obj = new JSONObject(String.valueOf(item.getValue()));
                    long triggerAt = obj.getLong("triggerAt");
                    if (triggerAt <= now) continue;
                    int requestCode = obj.getInt("requestCode");
                    String title = obj.optString("title", "Evento");
                    String subtitle = obj.optString("subtitle", "Smart Agenda");

                    Intent alarmIntent = new Intent(context, AlarmReceiver.class);
                    alarmIntent.putExtra("title", title);
                    alarmIntent.putExtra("subtitle", subtitle);
                    alarmIntent.putExtra("requestCode", requestCode);

                    PendingIntent pi = PendingIntent.getBroadcast(
                        context,
                        requestCode,
                        alarmIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    );
                    AlarmManager.AlarmClockInfo info = new AlarmManager.AlarmClockInfo(triggerAt, pi);
                    am.setAlarmClock(info, pi);
                } catch (Exception ignored) {}
            }
        }

        SharedPreferences bp = context.getSharedPreferences(DailyBackupReceiver.BACKUP_PREFS, Context.MODE_PRIVATE);
        if (bp.getBoolean("autoBackupEnabled", false)) {
            DailyBackupReceiver.scheduleNext2AM(context);
        }
    }
}
`;
fs.writeFileSync(path.join(JAVA_DIR, 'BootReceiver.java'), bootReceiverJava, 'utf8');

// 10. SystemAlarmPlugin.java (Alarmes + Permissões Overlay/FullScreen/Bateria + StatFs GB + MediaStore Download + Backup 02h)
const pluginJava = `package ${PACKAGE_NAME};

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.os.StatFs;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "SystemAlarm")
public class SystemAlarmPlugin extends Plugin {
    public static final String PREFS_NAME = "agenda_org_alarms";

    @PluginMethod
    public void scheduleAlarm(PluginCall call) {
        String id = call.getString("id", "default");
        String title = call.getString("title", "Evento");
        String subtitle = call.getString("subtitle", "Smart Agenda");
        Long triggerAt = call.getLong("triggerAt");

        if (triggerAt == null || triggerAt <= System.currentTimeMillis()) {
            call.resolve(new JSObject().put("scheduled", false));
            return;
        }

        Context ctx = getContext();
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) {
            call.reject("AlarmManager indisponível");
            return;
        }

        int requestCode = Math.abs(id.hashCode());
        Intent intent = new Intent(ctx, AlarmReceiver.class);
        intent.putExtra("title", title);
        intent.putExtra("subtitle", subtitle);
        intent.putExtra("requestCode", requestCode);

        PendingIntent pi = PendingIntent.getBroadcast(
            ctx,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        try {
            AlarmManager.AlarmClockInfo info = new AlarmManager.AlarmClockInfo(triggerAt, pi);
            am.setAlarmClock(info, pi);

            JSONObject saved = new JSONObject();
            saved.put("requestCode", requestCode);
            saved.put("title", title);
            saved.put("subtitle", subtitle);
            saved.put("triggerAt", triggerAt);
            SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString(id, saved.toString()).apply();

            call.resolve(new JSObject().put("scheduled", true));
        } catch (Exception e) {
            call.reject("Erro ao agendar alarme: " + e.getMessage());
        }
    }

    @PluginMethod
    public void cancelAlarm(PluginCall call) {
        String id = call.getString("id", "");
        if (id.isEmpty()) {
            call.resolve();
            return;
        }
        Context ctx = getContext();
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        int requestCode = Math.abs(id.hashCode());
        Intent intent = new Intent(ctx, AlarmReceiver.class);
        PendingIntent pi = PendingIntent.getBroadcast(
            ctx,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        if (am != null) am.cancel(pi);
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().remove(id).apply();
        call.resolve(new JSObject().put("canceled", true));
    }

    @PluginMethod
    public void getAlarmPermissionsStatus(PluginCall call) {
        Context ctx = getContext();
        boolean canOverlay = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx);
        boolean canExact = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            canExact = am != null && am.canScheduleExactAlarms();
        }
        boolean canFullScreen = true;
        if (Build.VERSION.SDK_INT >= 34) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            canFullScreen = nm != null && nm.canUseFullScreenIntent();
        }
        boolean ignoringBattery = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            ignoringBattery = pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
        }
        JSObject ret = new JSObject();
        ret.put("canDrawOverlays", canOverlay);
        ret.put("canScheduleExactAlarms", canExact);
        ret.put("canUseFullScreenIntent", canFullScreen);
        ret.put("ignoringBatteryOptimizations", ignoringBattery);
        call.resolve(ret);
    }

    @PluginMethod
    public void openOverlaySettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void openFullScreenIntentSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 34) {
            Intent intent = new Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT");
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                getContext().startActivity(intent);
            } catch (Exception ignored) {
                Intent fallback = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                fallback.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                getContext().startActivity(intent);
            } catch (Exception ignored) {}
        }
        call.resolve();
    }

    @PluginMethod
    public void getDeviceStorageInfo(PluginCall call) {
        try {
            StatFs stat = new StatFs(Environment.getDataDirectory().getPath());
            long available = stat.getAvailableBytes();
            long total = stat.getTotalBytes();
            JSObject ret = new JSObject();
            ret.put("availableBytes", available);
            ret.put("totalBytes", total);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Erro ao ler armazenamento: " + e.getMessage());
        }
    }

    @PluginMethod
    public void saveMediaToDevice(PluginCall call) {
        String base64Data = call.getString("base64");
        String fileName = call.getString("fileName", "smart_agenda_file");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String mediaKind = call.getString("kind", "image");

        if (base64Data == null || base64Data.isEmpty()) {
            call.reject("Arquivo vazio");
            return;
        }

        try {
            byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
            Context ctx = getContext();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                Uri collection;
                if ("image".equals(mediaKind)) {
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Smart Agenda");
                    collection = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                } else {
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_MUSIC + "/Smart Agenda");
                    collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
                }
                ContentResolver resolver = ctx.getContentResolver();
                Uri uri = resolver.insert(collection, values);
                if (uri == null) {
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Smart Agenda");
                    uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                }
                if (uri == null) {
                    call.reject("Falha ao criar arquivo na memória interna");
                    return;
                }
                try (OutputStream os = resolver.openOutputStream(uri)) {
                    if (os != null) {
                        os.write(bytes);
                        os.flush();
                    }
                }
                call.resolve(new JSObject().put("saved", true).put("path", uri.toString()));
            } else {
                File dir = new File(
                    Environment.getExternalStoragePublicDirectory(
                        "image".equals(mediaKind) ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS
                    ),
                    "Smart Agenda"
                );
                if (!dir.exists()) dir.mkdirs();
                File target = new File(dir, fileName);
                try (FileOutputStream fos = new FileOutputStream(target)) {
                    fos.write(bytes);
                    fos.flush();
                }
                call.resolve(new JSObject().put("saved", true).put("path", target.getAbsolutePath()));
            }
        } catch (Exception e) {
            call.reject("Erro ao salvar mídia: " + e.getMessage());
        }
    }

    @PluginMethod
    public void scheduleDailyBackup(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(DailyBackupReceiver.BACKUP_PREFS, Context.MODE_PRIVATE);
        prefs.edit().putBoolean("autoBackupEnabled", true).apply();
        DailyBackupReceiver.scheduleNext2AM(ctx);
        call.resolve(new JSObject().put("scheduled", true));
    }

    @PluginMethod
    public void cancelDailyBackup(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(DailyBackupReceiver.BACKUP_PREFS, Context.MODE_PRIVATE);
        prefs.edit().putBoolean("autoBackupEnabled", false).remove("pendingBackupTriggerAt").apply();
        DailyBackupReceiver.cancelScheduled(ctx);
        call.resolve(new JSObject().put("canceled", true));
    }

    @PluginMethod
    public void consumePendingAutoBackup(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(DailyBackupReceiver.BACKUP_PREFS, Context.MODE_PRIVATE);
        long pendingAt = prefs.getLong("pendingBackupTriggerAt", 0L);
        if (pendingAt > 0L) {
            prefs.edit().remove("pendingBackupTriggerAt").apply();
        }
        call.resolve(new JSObject().put("pending", pendingAt > 0L).put("triggeredAt", pendingAt));
    }

    public static volatile String pendingOAuthFragment = null;

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || url.isEmpty()) {
            call.reject("URL vazia");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve(new JSObject().put("opened", true));
        } catch (Exception e) {
            call.reject("Não foi possível abrir o navegador: " + e.getMessage());
        }
    }

    @PluginMethod
    public void consumePendingOAuth(PluginCall call) {
        String frag = pendingOAuthFragment;
        pendingOAuthFragment = null;
        JSObject ret = new JSObject();
        ret.put("fragment", frag != null ? frag : "");
        call.resolve(ret);
    }

    @PluginMethod
    public void saveBackupFileToDownloads(PluginCall call) {
        String content = call.getString("content");
        String fileName = call.getString("fileName", "SmartAgenda_backup.json");
        if (content == null || content.isEmpty()) {
            call.reject("Conteúdo do backup está vazio.");
            return;
        }

        try {
            byte[] bytes = content.getBytes("UTF-8");
            Context ctx = getContext();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Smart Agenda");
                ContentResolver resolver = ctx.getContentResolver();
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    call.reject("Android bloqueou a criação do arquivo na pasta Downloads.");
                    return;
                }
                try (OutputStream os = resolver.openOutputStream(uri)) {
                    if (os == null) {
                        call.reject("Não foi possível abrir o arquivo para gravação.");
                        return;
                    }
                    os.write(bytes);
                    os.flush();
                }
                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("fileName", fileName);
                ret.put("folder", "Memória Interna > Downloads > Smart Agenda");
                ret.put("sizeBytes", bytes.length);
                call.resolve(ret);
            } else {
                File dir = new File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "Smart Agenda"
                );
                if (!dir.exists()) dir.mkdirs();
                File target = new File(dir, fileName);
                try (FileOutputStream fos = new FileOutputStream(target)) {
                    fos.write(bytes);
                    fos.flush();
                }
                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("fileName", fileName);
                ret.put("folder", "Memória Interna > Downloads > Smart Agenda");
                ret.put("sizeBytes", bytes.length);
                call.resolve(ret);
            }
        } catch (Exception e) {
            call.reject("Erro ao gravar backup local: " + e.getMessage());
        }
    }
}
`;
fs.writeFileSync(path.join(JAVA_DIR, 'SystemAlarmPlugin.java'), pluginJava, 'utf8');

// 11. MainActivity.java (SystemAlarmPlugin + Deep Link OAuth + Back Button + Microfone/Câmera/GPS + Insets)
const mainActivityJava = `package ${PACKAGE_NAME};

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private static final int PERM_REQUEST_CODE = 707;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SystemAlarmPlugin.class);
        super.onCreate(savedInstanceState);
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, true);
        window.setStatusBarColor(Color.parseColor("#0A0E15"));
        window.setNavigationBarColor(Color.parseColor("#0A0E15"));
        requestRuntimePermissions();
        handleOAuthIntent(getIntent());

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = (bridge != null) ? bridge.getWebView() : null;
                if (webView == null) {
                    finish();
                    return;
                }
                webView.evaluateJavascript(
                    "(function(){ return window.__handleAndroidBack ? window.__handleAndroidBack() : 'exit'; })()",
                    value -> {
                        if (value != null && value.contains("handled")) {
                            return;
                        }
                        runOnUiThread(() -> moveTaskToBack(true));
                    }
                );
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleOAuthIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        handleOAuthIntent(getIntent());
    }

    private void handleOAuthIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data == null) return;
        if (!"smartagenda".equals(data.getScheme()) || !"oauth-callback".equals(data.getHost())) {
            return;
        }
        String fragment = data.getFragment();
        if (fragment == null || fragment.isEmpty()) {
            fragment = data.getQuery();
        }
        // Limpa para não processar duas vezes
        intent.setData(null);
        if (fragment == null || fragment.isEmpty()) return;

        SystemAlarmPlugin.pendingOAuthFragment = fragment;
        final String payload = fragment;
        runOnUiThread(() -> {
            WebView webView = (bridge != null) ? bridge.getWebView() : null;
            if (webView != null) {
                webView.evaluateJavascript(
                    "(function(){ if(window.__onSmartAgendaOAuth){ window.__onSmartAgendaOAuth(" + JSONObject.quote(payload) + "); } })()",
                    null
                );
            }
        });
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            final WebChromeClient originalClient = this.bridge.getWebView().getWebChromeClient();
            this.bridge.getWebView().setWebChromeClient(new WebChromeClient() {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> request.grant(request.getResources()));
                }

                @Override
                public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                    callback.invoke(origin, true, false);
                }

                @Override
                public boolean onShowFileChooser(
                    android.webkit.WebView webView,
                    android.webkit.ValueCallback<android.net.Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams
                ) {
                    if (originalClient != null) {
                        return originalClient.onShowFileChooser(webView, filePathCallback, fileChooserParams);
                    }
                    return super.onShowFileChooser(webView, filePathCallback, fileChooserParams);
                }
            });
        }
    }

    private void requestRuntimePermissions() {
        List<String> needed = new ArrayList<>();
        String[] perms = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            ? new String[]{
                Manifest.permission.RECORD_AUDIO,
                Manifest.permission.CAMERA,
                Manifest.permission.POST_NOTIFICATIONS,
                Manifest.permission.ACCESS_FINE_LOCATION
            }
            : new String[]{
                Manifest.permission.RECORD_AUDIO,
                Manifest.permission.CAMERA,
                Manifest.permission.ACCESS_FINE_LOCATION
            };

        for (String p : perms) {
            if (ContextCompat.checkSelfPermission(this, p) != PackageManager.PERMISSION_GRANTED) {
                needed.add(p);
            }
        }
        if (!needed.isEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), PERM_REQUEST_CODE);
        }
    }
}
`;
fs.writeFileSync(path.join(JAVA_DIR, 'MainActivity.java'), mainActivityJava, 'utf8');

console.log('Smart Agenda Android nativo v4.2 (OAuth Deep Link + Backup Downloads + Alarme Foreground + MediaStore) configurado!');
