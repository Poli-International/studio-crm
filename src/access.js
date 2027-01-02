// Optional studio password.
//
// Off by default: a studio with one trusted computer needs none. When the
// owner sets one (Settings), every device must sign in before it sees a page
// or an /api answer. On top of it, staff can have their own logins with a level
// (Settings > Staff): the sign-in page then asks who you are. The studio password
// keeps working and signs in as administrator.
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const COOKIE = 'studio_session';
const SESSION_DAYS = 30;
const hashOf = (password, salt) => crypto.scryptSync(String(password), salt, 64);

// The address a request is judged by. Express answers /API/Clients and /api/clients/ exactly like
// /api/clients, so every check below looks at what Express looks at: ASCII lower case, no slash at
// the end. (Judged as typed, "/API/..." passed for a page and skipped the level check.)
export const cleanPath = (p) => String(p || '').replace(/[A-Z]/g, (c) => c.toLowerCase()).replace(/\/+$/, '') || '/';

// "This computer": the request comes from the machine the CRM runs on, asks for it by its local name,
// came through no proxy, and was not sent by another website's page. A studio without a password
// answers such requests and no others.
const LOCAL_NAME = /^(localhost|127(\.\d{1,3}){3}|\[::1\])(:\d+)?$/i;
const isLoopback = (a) => a === '::1' || /^(::ffff:)?127(\.\d{1,3}){3}$/.test(String(a || ''));
export function isLocalRequest({ remoteAddress, host, origin, forwarded } = {}) {
  const loopback = isLoopback(remoteAddress);
  if (!loopback || forwarded || !LOCAL_NAME.test(String(host || ''))) return false;
  if (origin === undefined) return true;   // no page sent it (or the CRM's own page, reading)
  try { return new URL(origin).host.toLowerCase() === String(host).toLowerCase(); } catch (e) { return false; }   // "null", or another site's page
}

// The address wrong passwords are counted by. Behind a Cloudflare Tunnel every visitor arrives from this computer
// (cloudflared runs here), so one stranger locked out every phone and the studio PC itself (tunnel test, 2026-12-12).
// The visitor's own address is the one Cloudflare sends in Cf-Connecting-Ip; it is believed only from this
// computer, so a device on the studio network cannot choose the address it is counted by.
// ponytail: Cloudflare only; another proxy on this computer (nginx, Caddy) still counts everyone as one address.
export function visitorAddress({ remoteAddress, ip, cfConnectingIp } = {}) {
  return isLoopback(remoteAddress) && cfConnectingIp ? String(cfConnectingIp) : ip;
}
const NO_PASSWORD_ERROR = 'This studio has no password, so the CRM only opens on the computer it runs on. Create a studio password there (Settings) to use other devices.';

const NONE_TITLE = "This studio has no password yet";
const NONE_TEXT = "Without a studio password, the CRM opens only on the computer it runs on. On that computer, open the CRM, go to Settings and create the studio password. Then sign in here with it.";
// The words of the pages below, in the CRM's languages (translations not checked by native speakers).
const WORDS = {
  fr: {"This studio is protected by a password.":"Ce studio est protégé par un mot de passe.","Studio password":"Mot de passe du studio","Who are you?":"Qui êtes-vous ?","Your password":"Votre mot de passe","Sign in":"Se connecter","Could not sign in":"Connexion impossible","The server did not answer":"Le serveur n'a pas répondu","Wrong password":"Mot de passe incorrect","Too many wrong passwords. Wait half a minute and try again.":"Trop de mots de passe incorrects. Attendez une demi-minute et réessayez.","Too many wrong passwords. Wait a few minutes and try again.":"Trop de mots de passe incorrects. Attendez quelques minutes et réessayez.","Welcome to Studio CRM":"Bienvenue dans Studio CRM","Create the studio password. Every computer, tablet and phone will ask for it once before it opens the CRM, so nobody else on your network can see or change your clients.":"Créez le mot de passe du studio. Chaque ordinateur, tablette et téléphone le demandera une fois avant d'ouvrir le CRM, pour que personne d'autre sur votre réseau ne puisse voir ou modifier vos clients.","Studio password (at least 8 characters)":"Mot de passe du studio (8 caractères minimum)","The same password again":"Le même mot de passe une deuxième fois","Create password and open the CRM":"Créer le mot de passe et ouvrir le CRM","Continue without a password: the CRM will then open only on this computer (you can set one later in Settings)":"Continuer sans mot de passe : le CRM ne s'ouvrira alors que sur cet ordinateur (vous pourrez en définir un plus tard dans les Paramètres)","The two passwords are not the same":"Les deux mots de passe ne sont pas identiques","Could not save":"Enregistrement impossible","Use at least 8 characters":"Utilisez au moins 8 caractères","This studio has no password yet":"Ce studio n'a pas encore de mot de passe","Without a studio password, the CRM opens only on the computer it runs on. On that computer, open the CRM, go to Settings and create the studio password. Then sign in here with it.":"Sans mot de passe du studio, le CRM ne s'ouvre que sur l'ordinateur où il est installé. Sur cet ordinateur, ouvrez le CRM, allez dans les Paramètres et créez le mot de passe du studio. Connectez-vous ensuite ici avec ce mot de passe."},
  de: {"This studio is protected by a password.":"Dieses Studio ist durch ein Passwort geschützt.","Studio password":"Studio-Passwort","Who are you?":"Wer sind Sie?","Your password":"Ihr Passwort","Sign in":"Anmelden","Could not sign in":"Anmeldung nicht möglich","The server did not answer":"Der Server hat nicht geantwortet","Wrong password":"Falsches Passwort","Too many wrong passwords. Wait half a minute and try again.":"Zu viele falsche Passwörter. Warten Sie eine halbe Minute und versuchen Sie es erneut.","Too many wrong passwords. Wait a few minutes and try again.":"Zu viele falsche Passwörter. Warten Sie ein paar Minuten und versuchen Sie es erneut.","Welcome to Studio CRM":"Willkommen bei Studio CRM","Create the studio password. Every computer, tablet and phone will ask for it once before it opens the CRM, so nobody else on your network can see or change your clients.":"Legen Sie das Studio-Passwort an. Jeder Computer, jedes Tablet und jedes Telefon fragt einmal danach, bevor es das CRM öffnet, damit niemand sonst in Ihrem Netzwerk Ihre Kunden sehen oder ändern kann.","Studio password (at least 8 characters)":"Studio-Passwort (mindestens 8 Zeichen)","The same password again":"Dasselbe Passwort noch einmal","Create password and open the CRM":"Passwort anlegen und CRM öffnen","Continue without a password: the CRM will then open only on this computer (you can set one later in Settings)":"Ohne Passwort fortfahren: Das CRM lässt sich dann nur auf diesem Computer öffnen (Sie können später in den Einstellungen eines festlegen)","The two passwords are not the same":"Die beiden Passwörter sind nicht gleich","Could not save":"Speichern nicht möglich","Use at least 8 characters":"Verwenden Sie mindestens 8 Zeichen","This studio has no password yet":"Dieses Studio hat noch kein Passwort","Without a studio password, the CRM opens only on the computer it runs on. On that computer, open the CRM, go to Settings and create the studio password. Then sign in here with it.":"Ohne Studio-Passwort lässt sich das CRM nur auf dem Computer öffnen, auf dem es läuft. Öffnen Sie das CRM auf diesem Computer, gehen Sie zu den Einstellungen und legen Sie das Studio-Passwort an. Melden Sie sich danach hier damit an."},
  es: {"This studio is protected by a password.":"Este estudio está protegido con una contraseña.","Studio password":"Contraseña del estudio","Who are you?":"¿Quién es usted?","Your password":"Su contraseña","Sign in":"Entrar","Could not sign in":"No se pudo entrar","The server did not answer":"El servidor no respondió","Wrong password":"Contraseña incorrecta","Too many wrong passwords. Wait half a minute and try again.":"Demasiadas contraseñas incorrectas. Espere medio minuto y vuelva a intentarlo.","Too many wrong passwords. Wait a few minutes and try again.":"Demasiadas contraseñas incorrectas. Espere unos minutos y vuelva a intentarlo.","Welcome to Studio CRM":"Bienvenido a Studio CRM","Create the studio password. Every computer, tablet and phone will ask for it once before it opens the CRM, so nobody else on your network can see or change your clients.":"Cree la contraseña del estudio. Cada ordenador, tableta y teléfono la pedirá una vez antes de abrir el CRM, para que nadie más en su red pueda ver o cambiar sus clientes.","Studio password (at least 8 characters)":"Contraseña del estudio (al menos 8 caracteres)","The same password again":"La misma contraseña otra vez","Create password and open the CRM":"Crear la contraseña y abrir el CRM","Continue without a password: the CRM will then open only on this computer (you can set one later in Settings)":"Continuar sin contraseña: el CRM solo se abrirá entonces en este ordenador (puede establecer una más tarde en Ajustes)","The two passwords are not the same":"Las dos contraseñas no coinciden","Could not save":"No se pudo guardar","Use at least 8 characters":"Use al menos 8 caracteres","This studio has no password yet":"Este estudio aún no tiene contraseña","Without a studio password, the CRM opens only on the computer it runs on. On that computer, open the CRM, go to Settings and create the studio password. Then sign in here with it.":"Sin contraseña del estudio, el CRM solo se abre en el ordenador en el que está instalado. En ese ordenador, abra el CRM, vaya a Ajustes y cree la contraseña del estudio. Después, entre aquí con ella."},
  it: {"This studio is protected by a password.":"Questo studio è protetto da una password.","Studio password":"Password dello studio","Who are you?":"Chi siete?","Your password":"La vostra password","Sign in":"Accedi","Could not sign in":"Accesso non riuscito","The server did not answer":"Il server non ha risposto","Wrong password":"Password errata","Too many wrong passwords. Wait half a minute and try again.":"Troppe password errate. Attendete mezzo minuto e riprovate.","Too many wrong passwords. Wait a few minutes and try again.":"Troppe password errate. Attendete qualche minuto e riprovate.","Welcome to Studio CRM":"Benvenuti in Studio CRM","Create the studio password. Every computer, tablet and phone will ask for it once before it opens the CRM, so nobody else on your network can see or change your clients.":"Create la password dello studio. Ogni computer, tablet e telefono la chiederà una volta prima di aprire il CRM, così nessun altro sulla vostra rete potrà vedere o modificare i vostri clienti.","Studio password (at least 8 characters)":"Password dello studio (almeno 8 caratteri)","The same password again":"La stessa password di nuovo","Create password and open the CRM":"Crea la password e apri il CRM","Continue without a password: the CRM will then open only on this computer (you can set one later in Settings)":"Continua senza password: il CRM si aprirà allora solo su questo computer (potete impostarla più tardi nelle Impostazioni)","The two passwords are not the same":"Le due password non coincidono","Could not save":"Salvataggio non riuscito","Use at least 8 characters":"Usate almeno 8 caratteri","This studio has no password yet":"Questo studio non ha ancora una password","Without a studio password, the CRM opens only on the computer it runs on. On that computer, open the CRM, go to Settings and create the studio password. Then sign in here with it.":"Senza la password dello studio, il CRM si apre solo sul computer su cui è installato. Su quel computer aprite il CRM, andate nelle Impostazioni e create la password dello studio. Poi accedete qui con quella password."},
  nl: {"This studio is protected by a password.":"Deze studio is beveiligd met een wachtwoord.","Studio password":"Studiowachtwoord","Who are you?":"Wie bent u?","Your password":"Uw wachtwoord","Sign in":"Aanmelden","Could not sign in":"Aanmelden mislukt","The server did not answer":"De server gaf geen antwoord","Wrong password":"Verkeerd wachtwoord","Too many wrong passwords. Wait half a minute and try again.":"Te veel verkeerde wachtwoorden. Wacht een halve minuut en probeer het opnieuw.","Too many wrong passwords. Wait a few minutes and try again.":"Te veel verkeerde wachtwoorden. Wacht een paar minuten en probeer het opnieuw.","Welcome to Studio CRM":"Welkom bij Studio CRM","Create the studio password. Every computer, tablet and phone will ask for it once before it opens the CRM, so nobody else on your network can see or change your clients.":"Maak het studiowachtwoord aan. Elke computer, tablet en telefoon vraagt er één keer om voordat het CRM opent, zodat niemand anders op uw netwerk uw klanten kan zien of wijzigen.","Studio password (at least 8 characters)":"Studiowachtwoord (minstens 8 tekens)","The same password again":"Hetzelfde wachtwoord nog een keer","Create password and open the CRM":"Wachtwoord aanmaken en CRM openen","Continue without a password: the CRM will then open only on this computer (you can set one later in Settings)":"Doorgaan zonder wachtwoord: het CRM opent dan alleen op deze computer (u kunt er later een instellen in Instellingen)","The two passwords are not the same":"De twee wachtwoorden zijn niet hetzelfde","Could not save":"Opslaan mislukt","Use at least 8 characters":"Gebruik minstens 8 tekens","This studio has no password yet":"Deze studio heeft nog geen wachtwoord","Without a studio password, the CRM opens only on the computer it runs on. On that computer, open the CRM, go to Settings and create the studio password. Then sign in here with it.":"Zonder studiowachtwoord opent het CRM alleen op de computer waarop het draait. Open het CRM op die computer, ga naar Instellingen en maak het studiowachtwoord aan. Meld u daarna hier daarmee aan."},
  pt: {"This studio is protected by a password.":"Este estúdio está protegido por uma senha.","Studio password":"Senha do estúdio","Who are you?":"Quem é?","Your password":"A sua senha","Sign in":"Entrar","Could not sign in":"Não foi possível entrar","The server did not answer":"O servidor não respondeu","Wrong password":"Senha errada","Too many wrong passwords. Wait half a minute and try again.":"Muitas senhas erradas. Aguarde meio minuto e tente de novo.","Too many wrong passwords. Wait a few minutes and try again.":"Muitas senhas erradas. Aguarde alguns minutos e tente de novo.","Welcome to Studio CRM":"Bem-vindo ao Studio CRM","Create the studio password. Every computer, tablet and phone will ask for it once before it opens the CRM, so nobody else on your network can see or change your clients.":"Crie a senha do estúdio. Cada computador, tablet e celular vai pedi-la uma vez antes de abrir o CRM, para que mais ninguém na sua rede possa ver ou alterar os seus clientes.","Studio password (at least 8 characters)":"Senha do estúdio (pelo menos 8 caracteres)","The same password again":"A mesma senha outra vez","Create password and open the CRM":"Criar a senha e abrir o CRM","Continue without a password: the CRM will then open only on this computer (you can set one later in Settings)":"Continuar sem senha: o CRM só abrirá então neste computador (pode definir uma mais tarde nas Configurações)","The two passwords are not the same":"As duas senhas não são iguais","Could not save":"Não foi possível salvar","Use at least 8 characters":"Use pelo menos 8 caracteres","This studio has no password yet":"Este estúdio ainda não tem senha","Without a studio password, the CRM opens only on the computer it runs on. On that computer, open the CRM, go to Settings and create the studio password. Then sign in here with it.":"Sem senha do estúdio, o CRM só abre no computador onde está instalado. Nesse computador, abra o CRM, vá às Configurações e crie a senha do estúdio. Depois, entre aqui com ela."},
  th: {"This studio is protected by a password.":"สตูดิโอนี้ป้องกันด้วยรหัสผ่าน","Studio password":"รหัสผ่านสตูดิโอ","Who are you?":"คุณคือใคร?","Your password":"รหัสผ่านของคุณ","Sign in":"เข้าสู่ระบบ","Could not sign in":"เข้าสู่ระบบไม่ได้","The server did not answer":"เซิร์ฟเวอร์ไม่ตอบสนอง","Wrong password":"รหัสผ่านไม่ถูกต้อง","Too many wrong passwords. Wait half a minute and try again.":"ใส่รหัสผ่านผิดหลายครั้งเกินไป รอครึ่งนาทีแล้วลองใหม่","Too many wrong passwords. Wait a few minutes and try again.":"ใส่รหัสผ่านผิดหลายครั้งเกินไป รอไม่กี่นาทีแล้วลองใหม่","Welcome to Studio CRM":"ยินดีต้อนรับสู่ Studio CRM","Create the studio password. Every computer, tablet and phone will ask for it once before it opens the CRM, so nobody else on your network can see or change your clients.":"สร้างรหัสผ่านสตูดิโอ คอมพิวเตอร์ แท็บเล็ต และโทรศัพท์ทุกเครื่องจะถามรหัสนี้หนึ่งครั้งก่อนเปิด CRM เพื่อไม่ให้คนอื่นในเครือข่ายของคุณเห็นหรือแก้ไขข้อมูลลูกค้าได้","Studio password (at least 8 characters)":"รหัสผ่านสตูดิโอ (อย่างน้อย 8 ตัวอักษร)","The same password again":"รหัสผ่านเดิมอีกครั้ง","Create password and open the CRM":"สร้างรหัสผ่านและเปิด CRM","Continue without a password: the CRM will then open only on this computer (you can set one later in Settings)":"ดำเนินการต่อโดยไม่มีรหัสผ่าน: CRM จะเปิดได้เฉพาะบนคอมพิวเตอร์เครื่องนี้เท่านั้น (ตั้งรหัสผ่านภายหลังได้ในการตั้งค่า)","The two passwords are not the same":"รหัสผ่านทั้งสองไม่ตรงกัน","Could not save":"บันทึกไม่ได้","Use at least 8 characters":"ใช้อย่างน้อย 8 ตัวอักษร","This studio has no password yet":"สตูดิโอนี้ยังไม่มีรหัสผ่าน","Without a studio password, the CRM opens only on the computer it runs on. On that computer, open the CRM, go to Settings and create the studio password. Then sign in here with it.":"หากไม่มีรหัสผ่านสตูดิโอ CRM จะเปิดได้เฉพาะบนคอมพิวเตอร์ที่ติดตั้งโปรแกรมเท่านั้น ให้เปิด CRM บนคอมพิวเตอร์เครื่องนั้น ไปที่การตั้งค่า แล้วสร้างรหัสผ่านสตูดิโอ จากนั้นจึงเข้าสู่ระบบที่นี่ด้วยรหัสผ่านนั้น"},
};
const WORDS_JSON = JSON.stringify(WORDS);

const LOGIN_PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex"><title>Studio CRM: sign in</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B1120;color:#F8FAFC;font-family:system-ui,sans-serif}
form{background:#0F172A;border:1px solid #334155;border-radius:16px;padding:28px;width:min(92vw,360px)}h1{font-size:1.2rem;margin:0 0 6px}
p{color:#94A3B8;font-size:.85rem;margin:0 0 18px}input{width:100%;box-sizing:border-box;padding:11px 12px;background:#1E293B;border:1px solid #475569;border-radius:8px;color:#F8FAFC;font-size:1rem}
button{margin-top:14px;width:100%;padding:11px;background:#2563EB;color:#FFF;border:none;border-radius:8px;font-weight:800;font-size:.95rem;cursor:pointer}
#error{color:#FCA5A5;font-size:.85rem;min-height:1.2em;margin-top:10px}</style></head>
<body><form id="login-form"><img src="/assets/studio_crm_icon.png" alt="" width="72" height="72" style="display:block;margin:0 auto 12px;border-radius:14px"><h1>Studio CRM</h1><p>This studio is protected by a password.</p>
<label for="login-password" style="display:block;font-size:.8rem;color:#94A3B8;margin-bottom:4px">Studio password</label>
<div id="login-who-row" style="display:none;margin-bottom:10px;"><label for="login-who" style="display:block;font-size:.8rem;color:#94A3B8;margin-bottom:4px">Who are you?</label>
<select id="login-who" style="width:100%;box-sizing:border-box;padding:11px 12px;background:#1E293B;border:1px solid #475569;border-radius:8px;color:#F8FAFC;font-size:1rem"></select></div>
<input type="password" id="login-password" autocomplete="current-password" required autofocus>
<button type="submit" id="login-submit">Sign in</button><div id="error" role="alert"></div></form>
<script>
var WORDS = ${WORDS_JSON};
var LANG = (function () { var l = null; try { l = localStorage.getItem('studio_crm_lang') || localStorage.getItem('poli_tools_language'); } catch (e) {}
  return (l || (navigator.language || 'en')).slice(0, 2).toLowerCase(); })();
function L(en) { return (WORDS[LANG] && WORDS[LANG][en]) || en; }
function translatePage() {
  document.documentElement.lang = LANG;
  var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n;
  while ((n = w.nextNode())) { var t = n.nodeValue.trim(); if (t && L(t) !== t) n.nodeValue = n.nodeValue.replace(t, L(t)); }
}
translatePage();
</script>
<script>
// staff logins: everyone signs in with their own name and password (the studio password still works)
fetch('/api/access/people').then(function (r) { return r.json(); }).then(function (people) {
  if (!people.length) return;
  var who = document.getElementById('login-who');
  // the studio password first: whoever signed in with it before keeps doing so
  who.innerHTML = '<option value="">' + L('Studio password') + '</option>' + people.map(function (p) { return '<option value="' + p.id + '">' + p.name.replace(/[<>&"]/g, '') + '</option>'; }).join('');
  document.getElementById('login-who-row').style.display = '';
  document.querySelector('label[for="login-password"]').textContent = L('Your password');
}).catch(function () {});
document.getElementById('login-form').addEventListener('submit', async function (e) {
  e.preventDefault();
  var error = document.getElementById('error');
  error.textContent = '';
  try {
    var res = await fetch('/api/access/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: document.getElementById('login-password').value, staff_id: (document.getElementById('login-who') || {}).value || undefined }) });
    if (res.ok) { window.location.reload(); return; }
    error.textContent = L((await res.json()).error || 'Could not sign in');
  } catch (err) { error.textContent = L('The server did not answer'); }
});
</script></body></html>`;

// First start: the studio chooses before anything else loads. No default password: everyone
// who downloads the CRM would know it.
const SETUP_PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex"><title>Studio CRM: first start</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B1120;color:#F8FAFC;font-family:system-ui,sans-serif}
form{background:#0F172A;border:1px solid #334155;border-radius:16px;padding:28px;width:min(92vw,420px)}h1{font-size:1.25rem;margin:0 0 8px}
p{color:#94A3B8;font-size:.88rem;margin:0 0 16px;line-height:1.5}label{display:block;font-size:.8rem;color:#94A3B8;margin:10px 0 4px}
input{width:100%;box-sizing:border-box;padding:11px 12px;background:#1E293B;border:1px solid #475569;border-radius:8px;color:#F8FAFC;font-size:1rem}
button{margin-top:16px;width:100%;padding:11px;background:#2563EB;color:#FFF;border:none;border-radius:8px;font-weight:800;font-size:.95rem;cursor:pointer}
.skip{display:block;margin-top:14px;background:none;border:none;color:#94A3B8;font-size:.82rem;text-decoration:underline;cursor:pointer;width:auto;padding:0;font-weight:400}
#error{color:#FCA5A5;font-size:.85rem;min-height:1.2em;margin-top:10px}</style></head>
<body><form id="setup-form"><img src="/assets/studio_crm_icon.png" alt="" width="72" height="72" style="display:block;margin:0 auto 12px;border-radius:14px"><h1>Welcome to Studio CRM</h1>
<p>Create the studio password. Every computer, tablet and phone will ask for it once before it opens the CRM, so nobody else on your network can see or change your clients.</p>
<label for="setup-password">Studio password (at least 8 characters)</label>
<input type="password" id="setup-password" autocomplete="new-password" required minlength="8" autofocus>
<label for="setup-again">The same password again</label>
<input type="password" id="setup-again" autocomplete="new-password" required minlength="8">
<button type="submit" id="setup-submit">Create password and open the CRM</button>
<button type="button" class="skip" id="setup-skip">Continue without a password: the CRM will then open only on this computer (you can set one later in Settings)</button>
<div id="error" role="alert"></div></form>
<script>
var WORDS = ${WORDS_JSON};
var LANG = (function () { var l = null; try { l = localStorage.getItem('studio_crm_lang') || localStorage.getItem('poli_tools_language'); } catch (e) {}
  return (l || (navigator.language || 'en')).slice(0, 2).toLowerCase(); })();
function L(en) { return (WORDS[LANG] && WORDS[LANG][en]) || en; }
function translatePage() {
  document.documentElement.lang = LANG;
  var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n;
  while ((n = w.nextNode())) { var t = n.nodeValue.trim(); if (t && L(t) !== t) n.nodeValue = n.nodeValue.replace(t, L(t)); }
}
translatePage();
</script>
<script>
var error = document.getElementById('error');
async function post(url, body) {
  var res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  if (res.ok) { window.location.reload(); return; }
  error.textContent = L((await res.json().catch(function () { return {}; })).error || 'Could not save');
}
document.getElementById('setup-form').addEventListener('submit', function (e) {
  e.preventDefault();
  error.textContent = '';
  var a = document.getElementById('setup-password').value, b = document.getElementById('setup-again').value;
  if (a !== b) { error.textContent = L('The two passwords are not the same'); return; }
  post('/api/access/password', { next: a }).catch(function () { error.textContent = L('The server did not answer'); });
});
document.getElementById('setup-skip').addEventListener('click', function () {
  post('/api/access/skip').catch(function () { error.textContent = L('The server did not answer'); });
});
</script></body></html>`;

// First start from another device: a password must be created (going on without one is for the CRM's own computer).
const SETUP_PAGE_NO_SKIP = SETUP_PAGE.replace('id="setup-skip"', 'id="setup-skip" style="display:none"');

// No password and not the CRM's own computer: nothing opens, the page says what to do.
const NO_PASSWORD_PAGE = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex"><title>Studio CRM</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B1120;color:#F8FAFC;font-family:system-ui,sans-serif}
main{background:#0F172A;border:1px solid #334155;border-radius:16px;padding:28px;width:min(92vw,420px)}h1{font-size:1.2rem;margin:0 0 10px}
p{color:#94A3B8;font-size:.9rem;margin:0;line-height:1.55}</style></head>
<body><main><h1>${NONE_TITLE}</h1><p>${NONE_TEXT}</p></main>
<script>
var WORDS = ${WORDS_JSON};
var LANG = (function () { var l = null; try { l = localStorage.getItem('studio_crm_lang') || localStorage.getItem('poli_tools_language'); } catch (e) {}
  return (l || (navigator.language || 'en')).slice(0, 2).toLowerCase(); })();
document.documentElement.lang = LANG;
[].forEach.call(document.querySelectorAll('h1, p'), function (el) { var t = el.textContent; if (WORDS[LANG] && WORDS[LANG][t]) el.textContent = WORDS[LANG][t]; });
</script></body></html>`;

// Roles. Each staff login has a role; a role is a set of the areas below, ticked by an administrator
// in Settings, Roles (Henry, 2026-10-19). An Administrator may do everything, and is the only role
// that may change the studio settings, the team, the logins and the roles themselves.
// 'kiosk' is a tablet signed in with the kiosk password: it only receives forms and sends them back signed.
export const PERMISSIONS = ['clients', 'stock', 'compliance', 'rota', 'forms', 'finance', 'delete'];
// Front desk and Staff are always there (renamed in no language, their areas can be changed); what
// they could do before roles became editable is their default.
export const BUILT_IN_ROLES = [
  { id: 'front_desk', name: 'Front desk', perms: ['clients'] },
  { id: 'staff', name: 'Staff', perms: ['clients', 'stock', 'compliance', 'rota', 'forms'] },
];
// shared data that is studio settings: only an administrator may change it
const ADMIN_DATA = /^(studio_vat_config|studio_remote_sync_config|studio_scheduled_reports|poli_studio_profile|poli_studio_logo|poli_benchmark_studio_rates_v1|poli_kiosk_exit_pin|poli_pdf_generator_settings|poli_builder_theme_customization)$/;
const appDataNeed = (req) => {
  const key = String(((req || {}).params || {}).key || '');
  if (ADMIN_DATA.test(key)) return 'admin';
  if (/^poli-tax-/.test(key)) return 'finance';                          // the Tax Deduction Tracker's expenses
  // the compliance records the tools keep here (sterilisation, spore tests, sharps, machines, training) and the old
  // sanitisation log: the same level as their own routes (security audit 2026-12-20: any login could rewrite them)
  if (/^(autoclave_|poli-sharps-|poli-maint-|poli-bbp-)/.test(key) || key === 'studio_sanitization_logs') return 'compliance';
  return /^poli_form_builder_autosave/.test(key) ? 'forms' : 'any';     // the consent form designs
};

// Who may use each route of the CRM: one line per group of routes. `read` is for GET; `write` for POST, PUT
// and PATCH; DELETE needs `remove` when given, otherwise `write` together with the area 'delete' (an
// administrator's routes need nothing more). A level is 'kiosk' (a kiosk tablet may do it too), 'any' (any
// signed-in person), 'admin', or one of the PERMISSIONS a role is given in Settings, Roles.
// A route that is not in this table is for administrators only (tests/access-levels.test.js lists it).
// Reading stays open to every signed-in person except money and the administrator's areas (Patrick,
// 2026-10-19; confirmed 2026-12-12: Front desk keeps reading the clients' medical answers and waivers).
export const ROUTE_RULES = [
  { area: 'Signing in', read: 'any', write: 'any', routes: ['/api/access/login', '/api/access/people', '/api/kiosk/login'] },
  { area: 'A kiosk tablet: its sign-in state, its form, a scan into the form', read: 'kiosk', write: 'kiosk',
    routes: ['/api/access', '/api/access/logout', '/api/kiosk/next', '/api/kiosk/submit', '/api/scanner/scan'] },
  { area: 'The password, logins, roles, backups, the empty studio, updates, imports, CSV sync, new artists, erasing a client, the data of one person, the calendar addresses of the artists, the email account', read: 'admin', write: 'admin',
    routes: ['/api/email/settings', '/api/email/test', '/api/clients/:id/erase', '/api/clients/:id/export', '/api/staff/:id/calendar-address', '/api/access/idle', '/api/access/kiosk-password', '/api/access/password', '/api/access/roles', '/api/access/skip', '/api/access/staff-login',
      '/api/admin/start-empty', '/api/admin/update', '/api/database/backup-folder', '/api/database/create-snapshot', '/api/database/snapshot-status',
      '/api/clients/import-csv', '/api/inventory/import-csv', '/api/sync/config', '/api/sync/trigger',
      '/api/assessment/candidates', '/api/assessment/candidates/:id', '/api/assessment/candidates/:id/decision', '/api/assessment/candidates/:id/items',
      '/api/assessment/candidates/:id/start-trial', '/api/assessment/questions', '/api/assessment/questions/:id', '/api/assessment/rules', '/api/assessment/trials'] },
  { area: 'The team and the stations', read: 'any', write: 'admin', routes: ['/api/staff', '/api/staff/:id', '/api/stations', '/api/stations/:id'] },
  { area: 'AI with the studio\'s own key: the provider, the key, the monthly cap, the test call, the AI log', read: 'admin', write: 'admin',
    routes: ['/api/ai/settings', '/api/ai/test', '/api/ai/usage', '/api/ai/models'] },
  { area: 'AI drafts: a message for a client or an enquiry, and the person who used it', read: 'clients', write: 'clients', routes: ['/api/ai/draft', '/api/ai/accepted'] },
  { area: 'AI help: which AI features are on, and How do I...? from the user guide', read: 'any', write: 'any', routes: ['/api/ai/features', '/api/ai/help'] },
  { area: 'AI, Ask the records: the AI only chooses the question; each answer comes from a list the person may already read', read: 'any', write: 'any', routes: ['/api/ai/ask'] },
  { area: 'AI, the month in plain words: from the month report (Money)', read: 'finance', write: 'finance', routes: ['/api/ai/month'] },
  { area: 'AI, tidy a note and a message to an enquiry: nothing saved, the person saves it as usual', read: 'clients', write: 'clients', routes: ['/api/ai/tidy', '/api/ai/intake'] },
  { area: 'AI, say it in words: a tool\'s settings from a sentence; the tool calculates, nothing saved', read: 'any', write: 'any', routes: ['/api/ai/words'] },
  { area: 'AI, translate an aftercare sheet: a draft for the sheet editor', read: 'forms', write: 'forms', routes: ['/api/ai/translate'] },
  { area: 'AI reading a document: an invoice or an ink label (Stock), a receipt (Money), a certificate or an autoclave printout (Compliance)', read: 'admin',
    write: (req) => ({ invoice: 'stock', inklabel: 'stock', packet: 'stock', receipt: 'finance' }[((req || {}).body || {}).kind] || 'compliance'), routes: ['/api/ai/read'] },
  { area: 'Booth rent and pay terms: how each artist is paid, the rent due and paid, the statement', read: 'finance', write: 'finance',
    routes: ['/api/rent', '/api/rent/terms/:staffId', '/api/rent/:staffId/payments', '/api/rent/payments/:id', '/api/rent/:staffId/statement'] },
  // the amount still owed after a visit, for the desk too; letting a debt go is a Money decision (Henry, 2026-12-20)
  { area: 'Balances still owed after a visit (the amount, not the payments)', read: 'any', write: 'finance',
    routes: ['/api/balances', '/api/balances/:appointmentId/clear'] },
  { area: 'Money: the ledger, the margin, the commissions, the accounting exports', read: 'finance', write: 'clients', remove: 'finance',
    routes: ['/api/financial', '/api/financial/:id', '/api/financials/margin-calculator', '/api/staff/commissions', '/api/accounting/export/quickbooks', '/api/accounting/export/sage', '/api/accounting/export/csv', '/api/reports/month'] },
  { area: 'Clients and bookings: enquiries, clients, appointments, waivers, signed forms, work photos, gallery, flash, sending a form to a tablet, the messages to send by hand today', read: 'any', write: 'clients',
    routes: ['/api/client-messages/today', '/api/client-messages/done', '/api/clients', '/api/clients/:id', '/api/clients/:id/aftercare', '/api/clients/:id/consent-forms', '/api/clients/:id/id-check', '/api/clients/:id/photo',
      '/api/clients/:id/profile', '/api/clients/:id/restore', '/api/clients/:id/staff-notes', '/api/clients/:id/staff-notes/:noteId', '/api/clients/:id/tattoo-work',
      '/api/clients/:id/tattoo-work/:workId', '/api/appointments', '/api/appointments/:id', '/api/appointments/:id/status', '/api/appointments/:id/deposit', '/api/appointments/:id/arrived', '/api/appointments/:id/no-followup', '/api/appointments/:id/used', '/api/appointments/:id/used/:n', '/api/appointments/:id/piercings', '/api/appointments/:id/piercings/:n', '/api/clients/:id/piercings', '/api/stock/lots/:id/recall', '/api/today', '/api/appointments/propose-slots',
      '/api/waivers', '/api/consent-forms', '/api/consent-forms/:id/scans/:n', '/api/kiosk/send', '/api/kiosk/cancel',
      '/api/gallery', '/api/gallery/:id', '/api/gallery-pairs', '/api/gallery-pairs/:id', '/api/flash', '/api/flash/:id', '/api/flash/:id/claim',
      '/api/flash/:id/release', '/api/flash-order', '/api/flash-sheets', '/api/flash-sheets/:id',
      '/api/enquiries', '/api/enquiries/:id', '/api/enquiries/:id/message', '/api/enquiries/:id/client'] },
  { area: 'A signed form: everyone reads it; only an administrator removes one (1.1.0)', read: 'any', write: 'clients', remove: 'admin', routes: ['/api/consent-forms/:id', '/api/waivers/:id'] },
  { area: 'Counter sales: selling at the desk, the receipt, the cash count of the day', read: 'clients', write: 'clients',
    routes: ['/api/sales', '/api/sales/:id/receipt', '/api/sales/cash-count'] },
  { area: 'Stock and suppliers', read: 'any', write: 'stock',
    routes: ['/api/stock/lots', '/api/stock/receive', '/api/inventory', '/api/inventory/:id', '/api/inventory/import-history', '/api/inventory/purchase-orders', '/api/inventory/purchase-orders/:po_number/status',
      '/api/inventory/send-po-email', '/api/inventory/sterile-audit', '/api/inventory/suppliers', '/api/inventory/suppliers/:id', '/api/inventory/suppliers/:id/purchase-orders',
      '/api/inventory/suppliers/:id/timeline', '/api/inventory/suppliers/:id/timeline/:logId', '/api/inventory/sync-status', '/api/inventory/usage-heatmap'] },
  { area: 'Sterilization and compliance', read: 'any', write: 'compliance',
    routes: ['/api/compliance', '/api/compliance/autoclave-logs', '/api/compliance/sanitization-logs', '/api/compliance/due', '/api/compliance/records', '/api/compliance/pack', '/api/compliance/fire', '/api/compliance/fire-pack', '/api/compliance/documents', '/api/compliance/documents/:id', '/api/compliance/check-types', '/api/compliance/check-types/:id/stop', '/api/compliance/readiness', '/api/compliance/retention', '/api/team/training'] },
  { area: 'The shift rota', read: 'any', write: 'rota', routes: ['/api/staff/assign-shift', '/api/staff/monthly-schedule', '/api/staff/monthly-schedule/:id', '/api/staff/shifts'] },
  { area: 'Consent form designs and aftercare sheets', read: 'any', write: 'forms', routes: ['/api/aftercare/templates', '/api/aftercare/templates/:id'] },
  { area: 'The shared data of the screens (studio settings in it: administrators; form designs: Forms)', read: 'any', write: appDataNeed, routes: ['/api/app-data', '/api/app-data/:key'] },
  { area: 'Everyone at work: clocking in, station status, messages, the activity feed, photos, the scanner, the tablets list', read: 'any', write: 'any',
    routes: ['/api/staff/:id/shift', '/api/staff/:id/clients', '/api/stations/:id/status', '/api/messages', '/api/messages/:id', '/api/activity-logs',
      '/api/activity-logs/stream', '/api/photos/:name', '/api/scanner/devices', '/api/kiosk/devices', '/api/kiosk/addresses',
      '/api/studio-meta', '/api/sync/status'] },
  { area: 'An activity line: everyone reads it; only an administrator removes one (security audit 2026-12-20)', read: 'any', write: 'any', remove: 'admin', routes: ['/api/activity-logs/:id'] },
  { area: 'The incident log: everyone signed in records, reads and adds follow-up notes; nothing is changed or removed', read: 'any', write: 'any', routes: ['/api/incidents', '/api/incidents/:id/notes'] },
];
const RULE_OF = new Map(ROUTE_RULES.flatMap((g) => g.routes.map((r) => [r, g])));

// What a route needs, as a list: every level in it must be allowed. `req` is only read for the shared data's key.
export function needOf(method, route, req) {
  const g = RULE_OF.get(route);
  if (!g) return ['admin'];
  const level = (x) => (typeof x === 'function' ? x(req) : x);
  if (method === 'GET' || method === 'HEAD') return [level(g.read)];
  const write = level(g.write);
  if (method !== 'DELETE' || write === 'admin') return [write];
  return [level(g.remove || write), 'delete'];
}

// Pages and their files hold no studio data (that is all behind /api): only the CRM itself is closed to a kiosk tablet.
export const pageNeed = (p) => (['/', '/index.html'].includes(cleanPath(p)) ? 'any' : 'kiosk');

// The sign-in lock (B14): wrong passwords are counted per network address AND per login (a staff member, the
// studio password, the kiosk password). Five in a row lock both for half a minute; each new lock lasts twice
// as long as the one before, up to a quarter of an hour; a right password, or a day without a wrong one,
// starts again from half a minute. Kept in memory: a restart clears it.
export const LOCK = { tries: 5, first: 30000, longest: 15 * 60000, forget: 24 * 3600000 };
export function makeLock(now = Date.now) {
  const seen = new Map();   // key -> { count, locks, until, last }
  return {
    waitFor: (keys) => Math.max(0, ...keys.map((k) => ((seen.get(k) || {}).until || 0) - now())),
    fail(keys) {
      for (const k of keys) {
        const e = seen.get(k) || { count: 0, locks: 0, until: 0, last: 0 };
        if (now() - e.last > LOCK.forget) e.locks = 0;
        e.last = now();
        if (++e.count >= LOCK.tries) { e.count = 0; e.until = now() + Math.min(LOCK.longest, LOCK.first * 2 ** e.locks); e.locks++; }
        seen.set(k, e);
      }
    },
    succeed: (keys) => keys.forEach((k) => seen.delete(k)),
  };
}

// The headers every answer carries (B16). They stop: another website showing the CRM inside a frame of its own
// page (to trick a click), a browser guessing a file's type, the CRM's address being sent to other sites in
// the Referer, plugins, and a <base> tag or a form sending to another site. They do NOT stop a script written
// into a page: the screens still have hundreds of onclick="..." and style="..." attributes, so a strict
// Content-Security-Policy (script-src without 'unsafe-inline') would break them. Every screen escapes what it
// shows, and that remains the guard against a client name with HTML in it.
// font-src and connect-src (1.0.58): a page may load a font or call an address only on the CRM computer. The
// CRM promises to call no outside address (the update check is the server's, not a page's); the browser now
// refuses one even if a tool tried (the form builder loaded its font from Google until 1.0.58).
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; font-src 'self' data:; connect-src 'self' data: blob:",
};

export function installAccess(app, sqlite, getStaff = () => []) {
  app.disable('x-powered-by');
  // Data answers are never stored on the way: a Cloudflare "Cache Everything" rule in front of the CRM would
  // otherwise keep client records at Cloudflare. Photos say "private" themselves (a cache on the way skips them).
  app.use((req, res, next) => { res.set(SECURITY_HEADERS); if (/^\/api(\/|$)/i.test(req.path)) res.set('Cache-Control', 'no-store'); next(); });

  // Another website's page may not send or change anything (1.1.2). The cookie is SameSite=Lax already; this also holds
  // where a browser sends it anyway. The browser writes Sec-Fetch-Site itself, a page cannot change it.
  app.use((req, res, next) => (req.headers['sec-fetch-site'] === 'cross-site' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
    ? res.status(403).json({ error: 'This request came from another website' }) : next()));

  // The level check sits on each /api route, declared from here on: Express has already chosen the route, so
  // the check judges exactly the route that answers (capitals, a final slash or "3abc" change nothing). Its
  // need comes from ROUTE_RULES; a route that is not there is for administrators only.
  for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
    const declare = app[method].bind(app);
    app[method] = (route, ...handlers) => {
      if (handlers.length && Array.isArray(route)) { route.forEach((r) => app[method](r, ...handlers)); return app; }   // each address its own check
      if (!handlers.length || typeof route !== 'string' || !/^\/api/i.test(route)) return declare(route, ...handlers);   // app.get('a setting'), pages
      const verb = method.toUpperCase();
      if (!RULE_OF.has(route)) console.warn(`Studio CRM: ${verb} ${route} is not in ROUTE_RULES (src/access.js): administrators only.`);
      return declare(route, (req, res, next) => {
        const have = levelOf(req);
        if (needOf(req.method === 'HEAD' ? 'GET' : verb, route, req).every((need) => allowed(have, need))) return next();
        res.status(403).json({ error: `Your level (${have === 'kiosk' ? 'Kiosk tablet' : roleOf(have).name}) cannot do this. Ask an administrator.`, level: have });
      }, ...handlers);
    };
  }

  sqlite.exec('CREATE TABLE IF NOT EXISTS app_state (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)');
  const read = () => {
    const row = sqlite.prepare("SELECT value FROM app_state WHERE key = 'studioAccess'").get();
    try { return row ? JSON.parse(row.value) : null; } catch (e) { return null; }
  };
  const write = (value) => {
    if (!value) sqlite.prepare("DELETE FROM app_state WHERE key = 'studioAccess'").run();
    else sqlite.prepare('INSERT OR REPLACE INTO app_state (key, value, updated_at) VALUES (?, ?, ?)').run('studioAccess', JSON.stringify(value), new Date().toISOString());
  };

  // Forgotten password: an empty file named reset-password.txt in the data folder removes it at the next start.
  const dataDir = path.dirname(process.env.SQLITE_DB_PATH || path.join(process.cwd(), 'data', 'studio_crm.sqlite'));
  const resetFile = path.join(dataDir, 'reset-password.txt');
  if (fs.existsSync(resetFile)) {
    write(null);
    sqlite.prepare("DELETE FROM app_state WHERE key IN ('staffLogins', 'studioAccessChosen')").run();   // the first-start page again: any device may create the new password
    try { fs.unlinkSync(resetFile); } catch (e) { /* read-only folder: the password is removed all the same */ }
    console.log('The studio password and the staff logins were removed (reset-password.txt found).');
  }

  let access = read();                 // { salt, hash } or null
  const setting = (key) => { const row = sqlite.prepare('SELECT value FROM app_state WHERE key = ?').get(key); return row ? row.value : null; };
  const setSetting = (key, value) => sqlite.prepare('INSERT OR REPLACE INTO app_state (key, value, updated_at) VALUES (?, ?, ?)').run(key, String(value), new Date().toISOString());
  let idleMinutes = Number(setting('studioIdleMinutes')) || 0;   // the idle lock (0 = off)
  // a studio that already had a password or skipped has made its first-start choice
  const chosen = () => !!access || setting('studioAccessChosen') === 'yes';
  // sha256(token) -> { expiry, staffId, level, kiosk }. Staff sign in again after a restart; kiosk tablets on a
  // stand do not: their sessions are saved (hashed, so a copy of the database cannot be used to sign in).
  const sessions = new Map();
  const keyOf = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
  const saveKioskSessions = () => setSetting('kioskSessions', JSON.stringify([...sessions].filter(([, s]) => s.level === 'kiosk' && s.expiry > Date.now())));
  try { for (const [k, s] of JSON.parse(setting('kioskSessions') || '[]')) if (s.expiry > Date.now()) sessions.set(k, s); } catch (e) { /* unreadable: tablets sign in again */ }
  const logins = () => { try { return JSON.parse(setting('staffLogins') || '{}'); } catch (e) { return {}; } }; // staffId -> { salt, hash, level }
  const saveLogins = (value) => setSetting('staffLogins', JSON.stringify(value));
  // staff logins are on once anyone has one (and the studio password is set); the studio password stays the administrator's
  const loginsOn = () => !!access && Object.keys(logins()).length > 0;
  // on the team and not set inactive: a stopped trial or a deactivated person no longer signs in (security audit 2026-12-20)
  const onStaff = (id) => getStaff().some((p) => Number(p.id) === Number(id) && p.active !== false);
  // a staff member removed: their login and sessions go too, so a new person given the same id does not inherit them
  const forgetStaff = (id) => {
    const all = logins();
    if (all[id]) { delete all[id]; saveLogins(all); }
    for (const [t, x] of sessions) if (Number(x.staffId) === Number(id)) sessions.delete(t);
  };
  // the roles: the built-in ones with the areas the studio gave them, then the studio's own
  const roleList = () => {
    let saved = [];
    try { saved = JSON.parse(setting('staffRoles') || '[]'); } catch (e) { /* unreadable: the defaults */ }
    const mine = (id) => saved.find((r) => r.id === id);
    return [...BUILT_IN_ROLES.map((r) => ({ ...r, builtIn: true, perms: mine(r.id) ? mine(r.id).perms : r.perms })),
      ...saved.filter((r) => !BUILT_IN_ROLES.some((b) => b.id === r.id))];
  };
  const roleOf = (id) => id === 'admin' ? { id: 'admin', name: 'Administrator', perms: PERMISSIONS }
    : roleList().find((r) => r.id === id) || { id, name: 'No role', perms: [] };
  const allowed = (role, need) => {
    if (role === 'admin') return true;
    if (role === 'kiosk') return need === 'kiosk';
    if (need === 'kiosk' || need === 'any') return true;
    return need !== 'admin' && roleOf(role).perms.includes(need);
  };
  const checkHash = (password, entry) => { const given = hashOf(password, Buffer.from(entry.salt, 'hex')); const stored = Buffer.from(entry.hash, 'hex'); return given.length === stored.length && crypto.timingSafeEqual(given, stored); };
  const lock = makeLock();
  // answers 429 while the address or the login is locked; the first lock is half a minute, later ones longer
  // the computer the CRM runs on is never kept out by the lock of a login that someone elsewhere keeps hitting: it waits
  // only for its own wrong passwords (security audit 2026-12-20). Through a tunnel the visitor's address counts, not the
  // tunnel's loopback.
  const lockedOut = (keys, res, req) => {
    // the socket itself, and no Cloudflare header: a header is written by the visitor (lifecycle pass 2026-12-21: a claimed
    // loopback Cf-Connecting-Ip skipped the lock when a second proxy ran on the CRM computer)
    const here = req && isLoopback(req.socket.remoteAddress) && !req.headers['cf-connecting-ip'] && !req.headers['x-forwarded-for'];
    const own = here ? keys.filter((k) => k.startsWith('address:')) : keys;
    const wait = lock.waitFor(own);
    if (!wait) return false;
    res.status(429).json({ error: wait > LOCK.first ? 'Too many wrong passwords. Wait a few minutes and try again.' : 'Too many wrong passwords. Wait half a minute and try again.' });
    return true;
  };

  const matches = (password) => {
    if (!access) return false;
    const given = hashOf(password, Buffer.from(access.salt, 'hex'));
    const stored = Buffer.from(access.hash, 'hex');
    return given.length === stored.length && crypto.timingSafeEqual(given, stored);
  };
  const tokenOf = (req) => {
    const found = (req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).find(([name]) => name === COOKIE);
    return found ? found[1] : '';
  };
  // The idle lock is held here as well as in the open page: a phone whose browser was closed was otherwise signed
  // in for 30 days (tunnel test, 2026-12-12). A kiosk tablet on its stand is never signed out for waiting.
  const session = (req, touch = true) => {   // touch: false for a look that is not a use (the live stream)
    const k = keyOf(tokenOf(req));
    const s = sessions.get(k);
    if (!s || s.expiry <= Date.now()) return null;
    // a removed staff member is signed out (security audit 2026-12-20: their cookie kept working)
    if (s.staffId && !onStaff(s.staffId)) { sessions.delete(k); return null; }
    if (idleMinutes && s.level !== 'kiosk' && Date.now() - (s.lastUse || 0) > idleMinutes * 60000) { sessions.delete(k); return null; }
    if (touch) s.lastUse = Date.now();
    return s;
  };
  const signedIn = (req) => !!session(req);
  // for a connection that stays open (the activity stream): is it still signed in, and may it still see money? Checked at
  // each message, without counting as a use (lifecycle pass 2026-12-21: a stream kept sending after sign-out)
  const liveState = (req) => {
    if (!access) return { open: true, money: true };
    const s = session(req, false);
    if (!s) return { open: false, money: false };
    const lvl = s.level === 'kiosk' ? 'kiosk' : loginsOn() ? (s.level || 'front_desk') : 'admin';
    return { open: true, money: allowed(lvl, 'finance') };
  };
  // without staff logins everyone who is in may do everything, as before
  const levelOf = (req) => {
    const s = session(req) || {};
    if (s.level === 'kiosk') return 'kiosk';            // a kiosk tablet stays a kiosk, with or without staff logins
    return loginsOn() ? (s.level || 'front_desk') : 'admin';
  };
  // The kiosk password: separate from the studio password, so a tablet on a stand never holds the studio's.
  const kioskAccess = () => { try { return JSON.parse(setting('kioskAccess') || 'null'); } catch (e) { return null; } };
  // https: directly (the studio's own certificate), or through a tunnel on this computer that says the visitor
  // came over https. Then the cookie is Secure: a browser never sends it over plain http.
  const overHttps = (req) => req.secure || (isLoopback(req.socket.remoteAddress) && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https');
  const addressOf = (req) => visitorAddress({ remoteAddress: req.socket.remoteAddress, ip: req.ip, cfConnectingIp: req.headers['cf-connecting-ip'] });
  const startSession = (req, res, who = {}) => {
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(keyOf(token), { expiry: Date.now() + SESSION_DAYS * 86400000, lastUse: Date.now(), staffId: who.staffId || null, level: who.level || 'admin', kiosk: who.kiosk || null });
    if (who.level === 'kiosk') saveKioskSessions();
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${overHttps(req) ? '; Secure' : ''}`);
  };

  // What a device that has not signed in may reach while a password is set: the sign-in itself, and the
  // kiosk page with its own sign-in (the kiosk password). Nothing else, also not under /api/access.
  const BEFORE_SIGN_IN = ['/api/access', '/api/access/login', '/api/access/people', '/api/access/logout', '/api/kiosk/login', '/kiosk', '/kiosk.html'];
  const isLocal = (req) => isLocalRequest({ remoteAddress: req.socket.remoteAddress, host: req.headers.host, origin: req.headers.origin,
    forwarded: req.headers['x-forwarded-for'] || req.headers['x-forwarded-host'] || req.headers['x-real-ip'] || req.headers.forwarded });

  // The gate: before the static files and every route.
  app.use((req, res, next) => {
    const p = cleanPath(req.path);
    const api = p === '/api' || p.startsWith('/api/');
    if (p === '/assets/studio_crm_icon.png' || p === '/favicon.ico') return next();   // the logo on the welcome and sign-in pages: no studio data
    if (!chosen()) {
      // first start: any device may create the password; only the CRM's own computer may go on without one
      if (p === '/api/access' || p === '/api/access/password' || (p === '/api/access/skip' && isLocal(req))) return next();
      if (api) return res.status(401).json({ error: p === '/api/access/skip' ? NO_PASSWORD_ERROR : 'Create the studio password first (or choose to continue without one)' });
      return res.status(200).set('Cache-Control', 'no-store').type('html').send(isLocal(req) ? SETUP_PAGE : SETUP_PAGE_NO_SKIP);
    }
    if (!access) {
      // no password: the CRM answers the computer it runs on, and nobody else
      if (isLocal(req)) return next();
      if (api) return res.status(401).json({ error: NO_PASSWORD_ERROR });
      return res.status(401).set('Cache-Control', 'no-store').type('html').send(NO_PASSWORD_PAGE);
    }
    if (signedIn(req) || BEFORE_SIGN_IN.includes(p)) return next();
    if (api) return res.status(401).json({ error: 'Sign in with the studio password first' });
    res.status(401).set('Cache-Control', 'no-store').type('html').send(LOGIN_PAGE);
  });

  // Pages: the CRM itself is closed to a kiosk tablet. The /api routes check their own level (above).
  app.use((req, res, next) => {
    const p = cleanPath(req.path);
    const have = levelOf(req);
    if (have === 'kiosk') req.kioskSession = session(req);
    // the person signed in (with staff logins): the author of what they write, never a name from the request body
    const me = session(req);
    const person = me && me.staffId ? getStaff().find((x) => Number(x.id) === Number(me.staffId)) : null;
    req.me = person ? { id: person.id, name: person.name } : null;
    req.may = (need) => allowed(have, need);                 // for a route that shows part of its answer by level   // the tablet's own name lives here: see kioskOf() in server.js
    if (p === '/api' || p.startsWith('/api/')) return next();
    // a kiosk tablet that wanders to a CRM page (the home page, an old bookmark) goes back to its own page
    if (have === 'kiosk' && req.method === 'GET' && (p === '/index.html' || !/\.[a-z0-9]+$/i.test(p)) && !p.startsWith('/tools/') && p !== '/kiosk') return res.redirect('/kiosk');
    if (allowed(have, pageNeed(p))) return next();
    res.status(403).json({ error: `Your level (${have === 'kiosk' ? 'Kiosk tablet' : roleOf(have).name}) cannot do this. Ask an administrator.`, level: have });
  });

  app.get('/api/access', (req, res) => {
    if (access && !signedIn(req)) return res.json({ passwordSet: true, signedIn: false, chosen: true, staffLogins: loginsOn(), kioskPasswordSet: !!kioskAccess() });
    const s = session(req) || {};
    const me = s.staffId ? (getStaff().find((p) => Number(p.id) === Number(s.staffId)) || {}).name : null;
    const all = logins();
    res.json({ passwordSet: !!access, signedIn: !access || signedIn(req), chosen: chosen(),
      idleMinutes: Number(setting('studioIdleMinutes')) || 0,
      staffLogins: loginsOn(), level: levelOf(req), me: me || null, kioskPasswordSet: !!kioskAccess(),
      // this device's role: its name, and the areas it may open (an administrator: all of them)
      role: levelOf(req) === 'kiosk' ? null : roleOf(levelOf(req)),
      // who has a login and with which role, and the roles: for the staff list and Settings, administrators only
      logins: levelOf(req) === 'admin' ? Object.fromEntries(Object.entries(all).map(([id, l]) => [id, l.level])) : undefined,
      roles: levelOf(req) === 'admin' ? roleList() : undefined });
  });

  // The names on the sign-in page (only those with a login).
  app.get('/api/access/people', (req, res) => {
    if (!loginsOn()) return res.json([]);
    const all = logins();
    res.json(getStaff().filter((p) => all[p.id] && p.active !== false).map((p) => ({ id: p.id, name: p.name })));   // not the inactive
  });

  // Give a staff member a level and a login password, change them, or remove the login.
  app.post('/api/access/staff-login', (req, res) => {
    if (!access) return res.status(400).json({ error: 'Set the studio password first: staff logins come on top of it' });
    // the gate lets /api/access through: this one needs a signed-in administrator
    if (!signedIn(req)) return res.status(401).json({ error: 'Sign in first' });
    const { staff_id, level, password = '', remove } = req.body || {};
    const person = getStaff().find((p) => Number(p.id) === Number(staff_id));
    if (!person) return res.status(404).json({ error: 'Staff member not found' });
    const all = logins();
    if (remove) {
      delete all[person.id];
      saveLogins(all);
      for (const [t, s] of sessions) if (Number(s.staffId) === Number(person.id)) sessions.delete(t);
      return res.json({ ok: true, staffLogins: loginsOn() });
    }
    if (level !== 'admin' && !roleList().some((r) => r.id === level)) return res.status(400).json({ error: 'Choose one of the roles' });
    if (!all[person.id] && String(password).length < 8) return res.status(400).json({ error: 'Give them a password of at least 8 characters' });
    if (password && String(password).length < 8) return res.status(400).json({ error: 'Use at least 8 characters' });
    const entry = all[person.id] || {};
    if (password) { const salt = crypto.randomBytes(16); entry.salt = salt.toString('hex'); entry.hash = hashOf(password, salt).toString('hex'); }
    entry.level = level;
    all[person.id] = entry;
    saveLogins(all);
    // a changed level or password: that person signs in again
    for (const [t, s] of sessions) if (Number(s.staffId) === Number(person.id)) sessions.delete(t);
    res.json({ ok: true, staffLogins: loginsOn() });
  });

  // The roles and their areas (administrators: /api/access/ needs that level). The whole list comes back:
  // Front desk and Staff always stay; a role someone still has cannot be removed.
  app.put('/api/access/roles', (req, res) => {
    if (access && !signedIn(req)) return res.status(401).json({ error: 'Sign in first' });   // the gate lets /api/access through
    const given = Array.isArray((req.body || {}).roles) ? req.body.roles : null;
    if (!given) return res.status(400).json({ error: 'No roles were sent' });
    const before = roleList();
    const names = new Set(['administrator']);
    const next = [];
    for (const r of given) {
      const builtIn = BUILT_IN_ROLES.find((b) => b.id === r.id);
      const name = builtIn ? builtIn.name : String(r.name || '').trim().slice(0, 40);
      if (!name) return res.status(400).json({ error: 'Give every role a name' });
      if (names.has(name.toLowerCase())) return res.status(400).json({ error: `There are two roles named ${name}` });
      names.add(name.toLowerCase());
      const perms = PERMISSIONS.filter((p) => Array.isArray(r.perms) && r.perms.includes(p));
      const id = builtIn || before.some((b) => b.id === r.id) ? r.id : 'r_' + crypto.randomBytes(4).toString('hex');
      next.push({ id, name, perms });
    }
    for (const b of BUILT_IN_ROLES) if (!next.some((r) => r.id === b.id)) next.unshift({ id: b.id, name: b.name, perms: roleOf(b.id).perms });
    const all = logins();
    for (const r of before) {
      if (next.some((n) => n.id === r.id)) continue;
      const holder = Object.keys(all).find((id) => all[id].level === r.id);
      if (holder) {
        const who = (getStaff().find((p) => String(p.id) === String(holder)) || {}).name || 'someone';
        return res.status(400).json({ error: `${who} has the role ${r.name}: give them another role first` });
      }
    }
    setSetting('staffRoles', JSON.stringify(next));
    res.json({ ok: true, roles: roleList() });
  });

  // First start: continue without a password (it can be set later in Settings).
  app.post('/api/access/skip', (req, res) => {
    if (chosen()) return res.status(409).json({ error: 'Already set up' });
    setSetting('studioAccessChosen', 'yes');
    res.json({ ok: true });
  });

  // Idle lock: after this many minutes without use, a device signs out (0 = off). It needs the password.
  app.post('/api/access/idle', (req, res) => {
    if (!access || !signedIn(req)) return res.status(403).json({ error: 'Set a studio password first' });
    const minutes = Number((req.body || {}).minutes);
    if (![0, 5, 10, 15, 30].includes(minutes)) return res.status(400).json({ error: 'Choose off, 5, 10, 15 or 30 minutes' });
    setSetting('studioIdleMinutes', minutes);
    idleMinutes = minutes;
    res.json({ ok: true, idleMinutes: minutes });
  });

  app.post('/api/access/login', (req, res) => {
    const body = req.body || {};
    // removed or inactive: refused; the login itself is removed by the team routes, never by a sign-in attempt (lifecycle pass 2026-12-21)
    if (body.staff_id && !onStaff(body.staff_id)) return res.status(401).json({ error: 'Wrong password' });
    const entry = body.staff_id && loginsOn() ? logins()[body.staff_id] : null;
    const keys = ['address:' + addressOf(req), entry ? 'login:' + Number(body.staff_id) : 'login:studio'];
    if (lockedOut(keys, res, req)) return;
    const ok = entry ? checkHash(body.password, entry) : matches(body.password);
    if (!ok) {
      lock.fail(keys);
      return res.status(401).json({ error: 'Wrong password' });
    }
    lock.succeed(keys);
    startSession(req, res, entry ? { staffId: Number(body.staff_id), level: entry.level } : { level: 'admin' });
    res.json({ ok: true });
  });

  // Set or remove the kiosk password (administrators: /api/access/ needs that level). It needs the studio password:
  // without one every device is in anyway, and the kiosk page works with no sign-in.
  app.post('/api/access/kiosk-password', (req, res) => {
    if (!access) return res.status(400).json({ error: 'Set the studio password first: the kiosk password comes on top of it' });
    if (!signedIn(req)) return res.status(401).json({ error: 'Sign in first' });   // the gate lets /api/access through
    const password = String((req.body || {}).password || '');
    for (const [t, s] of sessions) if (s.level === 'kiosk') sessions.delete(t);  // tablets sign in again
    saveKioskSessions();
    if (!password) { sqlite.prepare("DELETE FROM app_state WHERE key = 'kioskAccess'").run(); return res.json({ ok: true, kioskPasswordSet: false }); }
    if (password.length < 6) return res.status(400).json({ error: 'Use at least 6 characters' });
    // each try counts: the "same as the studio password" answer must not become a way to guess it (lifecycle pass 2026-12-21)
    const keys = ['address:' + addressOf(req), 'kiosk-password-set'];
    if (lockedOut(keys, res, req)) return;
    lock.fail(keys);
    if (access && matches(password)) return res.status(400).json({ error: 'Use a different password from the studio password' });
    const salt = crypto.randomBytes(16);
    setSetting('kioskAccess', JSON.stringify({ salt: salt.toString('hex'), hash: hashOf(password, salt).toString('hex') }));
    res.json({ ok: true, kioskPasswordSet: true });
  });

  // A tablet signs in as a kiosk: it can then only receive forms and send them back signed.
  app.post('/api/kiosk/login', (req, res) => {
    const keys = ['address:' + addressOf(req), 'login:kiosk'];
    if (lockedOut(keys, res, req)) return;
    const entry = kioskAccess();
    if (!entry || !checkHash((req.body || {}).password, entry)) {
      lock.fail(keys);
      return res.status(401).json({ error: entry ? 'Wrong password' : 'No kiosk password is set: an administrator sets one in Settings' });
    }
    lock.succeed(keys);
    // the sign-in belongs to this tablet's name: it cannot then ask for a form waiting on another tablet
    startSession(req, res, { level: 'kiosk', kiosk: String((req.body || {}).name || '').trim().slice(0, 40) || 'Kiosk' });
    res.json({ ok: true });
  });

  app.post('/api/access/logout', (req, res) => {
    sessions.delete(keyOf(tokenOf(req)));
    saveKioskSessions();
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    res.json({ ok: true });
  });

  // Set, change or remove the password. Changing or removing needs the current one.
  app.post('/api/access/password', (req, res) => {
    const { current = '', next = '' } = req.body || {};
    const keys = ['address:' + addressOf(req), 'login:studio'];   // wrong guesses count as at the sign-in (lifecycle pass 2026-12-21)
    if (access && lockedOut(keys, res, req)) return;
    if (access && !matches(current)) { lock.fail(keys); return res.status(403).json({ error: 'The current password is wrong' }); }
    if (access) lock.succeed(keys);
    if (!next) {
      access = null;
      write(null);
      sessions.clear();
      saveKioskSessions();
      return res.json({ ok: true, passwordSet: false });
    }
    if (String(next).length < 8) return res.status(400).json({ error: 'Use at least 8 characters' });
    const salt = crypto.randomBytes(16);
    access = { salt: salt.toString('hex'), hash: hashOf(next, salt).toString('hex') };
    write(access);
    setSetting('studioAccessChosen', 'yes');
    sessions.clear();          // every other device signs in again
    saveKioskSessions();
    startSession(req, res);    // this one stays in
    res.json({ ok: true, passwordSet: true });
  });
  return { forgetStaff, liveState };
}
