// Read-only NapCat status probe for evidence collection.
// It uses the production napcat-login-client.js unchanged.
// It performs: POST /api/auth/login (ephemeral credential) + QQLogin/CheckLoginStatus + QQLogin/GetQQLoginInfo.
// It does not write configuration, start/stop services, or modify processes.
import { createNapCatLoginClient } from 'file:///D:/iT/dsh-im-bridge/napcat-login-client.js';

const client = createNapCatLoginClient({
  napcatDir: 'D:/iT/NapCat.52230.Shell',
  workDir: 'D:/iT/NapCat.52230.Shell'
});

const out = {
  capturedAt: new Date().toISOString(),
  source: 'D:/iT/NapCat.52230.Shell/config/webui.json',
  endpoint: 'http://127.0.0.1:6099/api/QQLogin/CheckLoginStatus',
  readOnly: true,
  status: null,
  loginInfo: null,
  errors: []
};

try {
  const s = await client.getStatus();
  out.status = {
    isLogin: s.isLogin,
    isOffline: s.isOffline,
    loginPhase: s.loginPhase,
    qrLoginAccepted: s.qrLoginAccepted,
    coreReady: s.coreReady,
    hasQrcodeUrl: Boolean(s.qrcodeurl),
    qrcodeUrlLength: s.qrcodeurl.length,
    hasLoginError: s.hasLoginError
  };
} catch (error) {
  out.errors.push(`STATUS:${error?.code || 'UNKNOWN'}:${error?.message || String(error)}`);
}

try {
  out.loginInfo = await client.getLoginInfo();
} catch (error) {
  out.errors.push(`LOGIN_INFO:${error?.code || 'UNKNOWN'}:${error?.message || String(error)}`);
}

console.log(JSON.stringify(out, null, 2));
