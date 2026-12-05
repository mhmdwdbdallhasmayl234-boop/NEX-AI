const $ = (id) => document.getElementById(id);
const form = $("chatForm"), input = $("messageInput"), messagesEl = $("messages");
let history = [];
let busy = false;
let activeRequestCount = 0;
const STORAGE_KEY = 'nex_ai_conversations_v1';
let conversations = [];
let activeConversationId = null;
let selectedImageData = null;
let selectedImageFile = null;

/* Firebase Authentication — NEX AI */
const firebaseConfig = {
  apiKey: "AIzaSyDMcFJkHOltgoz4zMuQOclL0v5CBOYdfLY",
  authDomain: "nex-ai-71cbe.firebaseapp.com",
  projectId: "nex-ai-71cbe",
  storageBucket: "nex-ai-71cbe.firebasestorage.app",
  messagingSenderId: "168958545230",
  appId: "1:168958545230:web:f0502d082aaf3c6f60e21f",
  measurementId: "G-MVLG36J1GV"
};
let nexAuth = null;
let nexUser = null;
function loadFirebaseScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error("تعذر تحميل مكتبة Firebase: " + src));
    document.head.appendChild(script);
  });
}
async function initNexAuth() {
  try {
    // Retry SDK loading if the browser/PWA failed to load the CDN scripts.
    if (!window.firebase?.initializeApp) {
      await loadFirebaseScript("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js");
    }
    if (!window.firebase?.auth) {
      await loadFirebaseScript("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js");
    }
    if (!window.firebase?.initializeApp || !window.firebase?.auth) {
      throw new Error("لم يتم تحميل Firebase App/Auth SDK من Google CDN.");
    }
    if (!window.firebase.apps.length) window.firebase.initializeApp(firebaseConfig);
    // When NEX is already open, keep push updates inside the app.
    // Do not create a system notification that interrupts an active chat.
    if (window.firebase.messaging && !window.__nexForegroundPushHandler) {
      const messaging = window.firebase.messaging();
      messaging.onMessage(payload => {
        if (document.visibilityState !== "visible") return;
        const body = payload?.notification?.body || "لديك تحديث جديد من NEX AI.";
        if (typeof toast === "function") toast(body);
      });
      window.__nexForegroundPushHandler = true;
    }
    nexAuth = window.firebase.auth();
    nexAuth.getRedirectResult().catch(handleAuthError);
    nexAuth.onAuthStateChanged(user => {
      nexUser = user || null;
      const label = $("accountButton");
      if (label) label.textContent = user ? ("👤 " + (user.displayName || user.email || "حسابي")) : "👤 تسجيل الدخول";
      const logout = $("logoutButton");
      if (logout) logout.hidden = !user;
      const deleteAccountLink = $("deleteAccountLink");
      if (deleteAccountLink) deleteAccountLink.hidden = !user;
      const status = $("accountStatus");
      if (status) status.textContent = user ? "ملفك الشخصي في NEX AI" : "سجّل الدخول لحفظ هويتك والوصول إلى حسابك.";
      const panel = $("profilePanel");
      if (panel) panel.hidden = !user;
      if (user) {
        $("profileName").textContent = user.displayName || "مستخدم NEX";
        $("profileEmail").textContent = user.email || "";
        $("profileNameInput").value = user.displayName || "";
        $("profilePhotoInput").value = user.photoURL || "";
        const avatar = $("profileAvatar");
        avatar.textContent = user.photoURL ? "" : (user.displayName || "مستخدم NEX").trim().charAt(0) || "👤";
        avatar.style.backgroundImage = user.photoURL ? "url('" + user.photoURL.replace(/['()\\\\]/g, "") + "')" : "none";
      }
      if (user) { loadAccountMemory(); resumePendingChatJobs(); }
      else if ($("memoryText")) { $("memoryText").value = ""; $("memoryStatus").textContent = "سجّل الدخول لإدارة ذاكرتك."; }
    });
  } catch (error) {
    console.error("NEX Firebase init:", error);
    nexAuth = null;
    toast("تعذر تجهيز الحسابات: " + (error?.message || "تحقق من اتصال الإنترنت ثم أعد تحميل التطبيق."));
  }
}
function handleAuthError(error) {
  const messages = {
    "auth/invalid-email":"صيغة البريد الإلكتروني غير صحيحة.",
    "auth/user-disabled":"هذا الحساب موقوف.",
    "auth/user-not-found":"لا يوجد حساب بهذا البريد.",
    "auth/wrong-password":"كلمة المرور غير صحيحة.",
    "auth/invalid-credential":"بيانات الدخول غير صحيحة.",
    "auth/email-already-in-use":"هذا البريد مسجل مسبقاً. سجّل الدخول بدلاً من إنشاء حساب.",
    "auth/weak-password":"كلمة المرور ضعيفة؛ استخدم 6 أحرف على الأقل.",
    "auth/popup-blocked":"المتصفح منع نافذة Google. جرّب تسجيل الدخول بالبريد.",
    "auth/unauthorized-domain":"عنوان التطبيق غير مضاف إلى النطاقات المسموح بها في Firebase."
  };
  toast(messages[error?.code] || ("تعذر إكمال العملية: " + (error?.message || "خطأ غير معروف")));
}
function openAccountModal() { $("accountModal").hidden = false; }
function closeAccountModal() { $("accountModal").hidden = true; }
$("accountButton").addEventListener("click", openAccountModal);
$("closeAccountModal").addEventListener("click", closeAccountModal);
$("accountModal").addEventListener("click", e => { if (e.target === $("accountModal")) closeAccountModal(); });
$("emailAuthButton").addEventListener("click", async () => {
  if (!nexAuth) return toast("خدمة الحسابات لم تجهز بعد.");
  const email = $("accountEmail").value.trim();
  const password = $("accountPassword").value;
  if (!email || !password) return toast("أدخل البريد الإلكتروني وكلمة المرور.");
  if (password.length < 6) return toast("كلمة المرور يجب أن تكون 6 أحرف على الأقل.");
  const mode = $("authMode").value;
  try {
    $("emailAuthButton").disabled = true;
    if (mode === "signup") await nexAuth.createUserWithEmailAndPassword(email, password);
    else await nexAuth.signInWithEmailAndPassword(email, password);
    closeAccountModal();
    toast(mode === "signup" ? "تم إنشاء حساب NEX AI بنجاح." : "مرحباً بعودتك إلى NEX AI.");
  } catch (error) { handleAuthError(error); }
  finally { $("emailAuthButton").disabled = false; }
});
$("authMode").addEventListener("change", () => {
  $("emailAuthButton").textContent = $("authMode").value === "signup" ? "إنشاء حساب" : "تسجيل الدخول";
});
$("googleAuthButton").addEventListener("click", async () => {
  if (!nexAuth) return toast("خدمة الحسابات لم تجهز بعد.");
  try {
    const provider = new window.firebase.auth.GoogleAuthProvider();
    await nexAuth.signInWithRedirect(provider);
  } catch (error) { handleAuthError(error); }
});
$("logoutButton").addEventListener("click", async () => {
  try { await nexAuth.signOut(); closeAccountModal(); toast("تم تسجيل الخروج."); }
  catch (error) { handleAuthError(error); }
});

async function enableNexNotifications() {
  if (window.Capacitor?.isNativePlatform?.()) return toast("الإشعارات الأصلية في نسخة Android لم تُربط بعد. استخدم نسخة الويب حالياً لتفعيل الإشعارات.");
  if (!nexUser) return toast("سجّل الدخول أولاً لتفعيل الإشعارات.");
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return toast("الإشعارات غير مدعومة في هذا المتصفح.");
  if (!window.firebase?.messaging) return toast("خدمة الإشعارات لم تُحمّل. حدّث التطبيق وحاول مجدداً.");
  const button = $("enableNotificationsButton");
  try {
    if (button) { button.disabled = true; button.textContent = "جارٍ التفعيل..."; }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") throw new Error("لم تسمح بإرسال الإشعارات.");
    const registration = await navigator.serviceWorker.ready;
    const messaging = window.firebase.messaging();
    const token = await messaging.getToken({ vapidKey: "BMhefmdABSqCiRD99AK8r61Ud21EK_37oRzLKg0o-ut-EeO0FPdTYCgbXjWpclWkntzfyfcojJMQFJjlCJR1DVo", serviceWorkerRegistration: registration });
    if (!token) throw new Error("لم يتم إنشاء رمز الإشعارات. تحقق من إعداد Firebase.");
    const idToken = await nexUser.getIdToken();
    const response = await fetch("/api/push/register", {
      method: "POST",
      headers: { "content-type": "application/json", "Authorization": "Bearer " + idToken },
      body: JSON.stringify({ token }), cache: "no-store"
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "تعذر حفظ إعداد الإشعارات.");
    if (button) button.textContent = "✓ الإشعارات مفعّلة";
    toast("تم تسجيل جهازك لاستقبال إشعارات NEX.");
  } catch (error) {
    if (button) button.textContent = "🔔 تفعيل إشعارات NEX";
    toast(error.message || "تعذر تفعيل الإشعارات.");
  } finally {
    if (button && button.textContent !== "✓ الإشعارات مفعّلة") button.disabled = false;
  }
}
$("enableNotificationsButton")?.addEventListener("click", enableNexNotifications);

async function testNexNotifications() {
  if (window.Capacitor?.isNativePlatform?.()) return toast("اختبار الإشعارات غير متاح في نسخة Android الحالية؛ تكامل Firebase Native Push ما زال مطلوباً.");
  if (!nexUser) return toast("سجّل الدخول أولاً.");
  const button = $("testNotificationsButton");
  try {
    if (button) { button.disabled = true; button.textContent = "جارٍ إرسال الإشعار..."; }
    const idToken = await nexUser.getIdToken();
    const response = await fetch("/api/push/test", {
      method: "POST",
      headers: { "Authorization": "Bearer " + idToken },
      cache: "no-store"
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.error || "لم يصل إشعار الاختبار.");
    toast("تم إرسال الإشعار التجريبي. تحقق من إشعارات هاتفك.");
    if (button) button.textContent = "✓ تم إرسال الاختبار";
  } catch (error) {
    toast(error.message || "تعذر إرسال إشعار الاختبار.");
    if (button) button.textContent = "إعادة اختبار الإشعارات";
  } finally {
    if (button) button.disabled = false;
  }
}
$("testNotificationsButton")?.addEventListener("click", testNexNotifications);

$("saveProfileButton").addEventListener("click", async () => {
  if (!nexUser) return toast("سجّل الدخول أولاً.");
  const displayName = $("profileNameInput").value.trim();
  const photoURL = $("profilePhotoInput").value.trim();
  if (!displayName) return toast("اكتب الاسم الذي تريد ظهوره في ملفك الشخصي.");
  if (photoURL) {
    try { const url = new URL(photoURL); if (!["http:","https:"].includes(url.protocol)) throw new Error(); }
    catch { return toast("رابط الصورة غير صحيح. استخدم رابطاً يبدأ بـ https://"); }
  }
  try {
    $("saveProfileButton").disabled = true;
    await nexUser.updateProfile({ displayName, photoURL: photoURL || null });
    await nexUser.reload();
    nexUser = nexAuth.currentUser;
    $("profileName").textContent = nexUser.displayName || displayName;
    $("accountButton").textContent = "👤 " + displayName;
    const avatar = $("profileAvatar");
    avatar.textContent = photoURL ? "" : displayName.charAt(0);
    avatar.style.backgroundImage = photoURL ? "url('" + photoURL.replace(/['()\\\\]/g, "") + "')" : "none";
    toast("تم تحديث ملفك الشخصي.");
  } catch (error) { handleAuthError(error); }
  finally { $("saveProfileButton").disabled = false; }
});


async function memoryRequest(method, payload) {
  if (!nexUser) throw new Error("سجّل الدخول أولاً.");
  const token = await nexUser.getIdToken();
  const response = await fetch("/api/memory", {
    method,
    headers: { "content-type": "application/json", "Authorization": "Bearer " + token },
    body: payload === undefined ? undefined : JSON.stringify(payload),
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "تعذر الوصول إلى الذاكرة.");
  return data;
}
async function loadAccountMemory() {
  const status = $("memoryStatus");
  if (!nexUser || !$("memoryText")) return;
  if (status) status.textContent = "جارٍ تحميل ذاكرتك...";
  try {
    const data = await memoryRequest("GET");
    $("memoryText").value = data.memory || "";
    if (status) status.textContent = data.updatedAt ? "تم تحميل ذاكرتك المحفوظة." : "لا توجد ذاكرة محفوظة بعد. أضف ما تريد أن يتذكره NEX.";
  } catch (error) {
    if (status) status.textContent = error.message || "تعذر تحميل الذاكرة.";
  }
}
$("saveMemoryButton")?.addEventListener("click", async () => {
  if (!nexUser) {
    $("memoryStatus").textContent = "يجب تسجيل الدخول أولاً لحفظ الذاكرة.";
    return toast("سجّل الدخول أولاً.");
  }
  const button = $("saveMemoryButton");
  const status = $("memoryStatus");
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = "جارٍ الحفظ...";
  status.textContent = "جارٍ إرسال ذاكرتك إلى قاعدة البيانات...";
  try {
    const data = await memoryRequest("PUT", { memory: $("memoryText").value });
    $("memoryText").value = data.memory || "";
    status.textContent = "✓ تم الحفظ بنجاح في ذاكرتك الدائمة.";
    button.textContent = "تم الحفظ ✓";
    toast("تم حفظ ذاكرة NEX الشخصية بنجاح.");
  } catch (error) {
    status.textContent = "تعذر الحفظ: " + (error.message || "حدث خطأ. حاول مرة أخرى.");
    button.textContent = "إعادة المحاولة";
    toast(error.message || "تعذر حفظ الذاكرة.");
  } finally {
    button.disabled = false;
    setTimeout(() => {
      if (button.textContent === "تم الحفظ ✓" || button.textContent === "إعادة المحاولة") button.textContent = originalLabel;
    }, 2500);
  }
});
$("deleteMemoryButton")?.addEventListener("click", async () => {
  if (!nexUser) return toast("سجّل الدخول أولاً.");
  if (!confirm("هل تريد حذف كل المعلومات المحفوظة في ذاكرة NEX لهذا الحساب؟")) return;
  const button = $("deleteMemoryButton");
  button.disabled = true;
  try {
    await memoryRequest("DELETE");
    $("memoryText").value = "";
    $("memoryStatus").textContent = "تم حذف الذاكرة المحفوظة لهذا الحساب.";
    toast("تم حذف الذاكرة.");
  } catch (error) {
    toast(error.message || "تعذر حذف الذاكرة.");
  } finally { button.disabled = false; }
});

let autoSpeakReplies = false;
function loadProfileSettings() {
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem("nex_profile_settings") || "{}"); } catch {}
  $("profileVoiceSetting").checked = !!prefs.voice;
  $("profileLightSetting").checked = !!prefs.light;
  $("profileEnglishSetting").checked = !!prefs.english;
  autoSpeakReplies = !!prefs.voice;
  $("voiceReplyToggle").setAttribute("aria-pressed", String(autoSpeakReplies));
  $("voiceReplyToggle").textContent = autoSpeakReplies ? "🔊 الردود الصوتية مفعّلة" : "🔇 الردود الصوتية متوقفة";
  document.documentElement.lang = prefs.english ? "en" : "ar";
  document.documentElement.dir = prefs.english ? "ltr" : "rtl";
  document.body.classList.toggle("light-mode", !!prefs.light);
}
function saveProfileSettings() {
  const prefs = { voice: $("profileVoiceSetting").checked, light: $("profileLightSetting").checked, english: $("profileEnglishSetting").checked };
  localStorage.setItem("nex_profile_settings", JSON.stringify(prefs));
  autoSpeakReplies = prefs.voice;
  $("voiceReplyToggle").setAttribute("aria-pressed", String(autoSpeakReplies));
  $("voiceReplyToggle").textContent = autoSpeakReplies ? "🔊 الردود الصوتية مفعّلة" : "🔇 الردود الصوتية متوقفة";
  document.documentElement.lang = prefs.english ? "en" : "ar";
  document.documentElement.dir = prefs.english ? "ltr" : "rtl";
  document.body.classList.toggle("light-mode", prefs.light);
  toast("تم حفظ إعداداتك على هذا الجهاز.");
}
["profileVoiceSetting","profileLightSetting","profileEnglishSetting"].forEach(id => $(id).addEventListener("change", saveProfileSettings));
loadProfileSettings();

function loadConversations(){try{const v=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]');conversations=Array.isArray(v)?v:[]}catch{conversations=[]}renderConversationList()}
function persistConversation(){if(!history.length)return;if(!activeConversationId)activeConversationId=(globalThis.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random().toString(36).slice(2));let item=conversations.find(x=>x.id===activeConversationId);if(!item){item={id:activeConversationId,title:(history.find(x=>x.role==='user')||{}).content?.slice(0,42)||'محادثة جديدة',updatedAt:Date.now(),messages:[]};conversations.unshift(item)}item.messages=history.slice(-100);item.updatedAt=Date.now();conversations.sort((a,b)=>b.updatedAt-a.updatedAt);conversations=conversations.slice(0,50);try{localStorage.setItem(STORAGE_KEY,JSON.stringify(conversations))}catch{toast('مساحة حفظ الهاتف ممتلئة؛ احذف بعض بيانات المتصفح.')}renderConversationList()}
function renderConversationList(){let box=document.getElementById('conversationHistory');if(!box){box=document.createElement('div');box.id='conversationHistory';box.className='conversation-history';const label=document.querySelector('.side-label');if(label)label.insertAdjacentElement('afterend',box)}if(!box)return;box.replaceChildren();const heading=document.createElement('div');heading.className='side-label';heading.textContent='محادثاتك المحفوظة';box.appendChild(heading);conversations.forEach(item=>{const b=document.createElement('button');b.className='history-item';b.textContent=item.title||'محادثة';b.title=item.title||'محادثة';b.addEventListener('click',()=>openConversation(item.id));box.appendChild(b)});if(!conversations.length){const empty=document.createElement('small');empty.className='history-empty';empty.textContent='ستظهر محادثاتك هنا';box.appendChild(empty)}}
function openConversation(id){const item=conversations.find(x=>x.id===id);if(!item)return;activeConversationId=id;history=Array.isArray(item.messages)?item.messages.slice():[];messagesEl.replaceChildren();$('welcome').hidden=history.length>0;history.forEach(m=>addMessage(m.role==='assistant'?'assistant':'user',m.content));closeSidebar()}
function restoreChat() {
  let legacy = [];
  try {
    const saved = JSON.parse(localStorage.getItem("nex_ai_chat_v1") || "[]");
    if (Array.isArray(saved)) legacy = saved.filter(item => item && ["user", "assistant"].includes(item.role) && typeof item.content === "string");
  } catch {}
  if (conversations.length) {
    openConversation(conversations[0].id);
  } else if (legacy.length) {
    history = legacy;
    activeConversationId = null;
    persistConversation();
    openConversation(activeConversationId);
  }
  try { localStorage.removeItem("nex_ai_chat_v1"); } catch {}
}

let nexSpeechRun = 0;

function splitSpeechText(value, maxLength = 2600) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return [];
  if (text.length <= maxLength) return [text];

  const sentences = text.match(/[^.!?؟؛]+[.!?؟؛]?/g) || [text];
  const chunks = [];
  let current = "";
  for (const sentence of sentences) {
    const part = sentence.trim();
    if (!part) continue;
    if (current && (current + " " + part).length > maxLength) {
      chunks.push(current.trim());
      current = part;
    } else {
      current = (current + " " + part).trim();
    }
    if (current.length > maxLength) {
      const words = current.split(" ");
      current = "";
      let piece = "";
      for (const word of words) {
        if (piece && (piece + " " + word).length > maxLength) {
          chunks.push(piece.trim());
          piece = word;
        } else {
          piece = (piece + " " + word).trim();
        }
      }
      current = piece;
    }
  }
  if (current) chunks.push(current.trim());
  return chunks;
}

function speakReply(text) {
  if (!(window.speechSynthesis && window.SpeechSynthesisUtterance)) {
    toast("ميزة الصوت غير مدعومة في هذا المتصفح.");
    return;
  }

  const synth = window.speechSynthesis;
  const runId = ++nexSpeechRun;
  const chunks = splitSpeechText(text);
  if (!chunks.length) return;

  // اختيار أفضل صوت عربي متاح على الجهاز؛ جودة الصوت تعتمد على الأصوات المثبتة في Android.
  const chooseArabicVoice = () => {
    const voices = synth.getVoices();
    return voices.find(v => /^ar[-_]?(SA|EG)([-_]|$)/i.test(v.lang)) ||
      voices.find(v => /^ar([_-]|$)/i.test(v.lang)) ||
      null;
  };

  const startSpeaking = () => {
    if (runId !== nexSpeechRun) return;
    const voice = chooseArabicVoice();
    chunks.forEach((chunk, index) => {
      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.lang = voice?.lang || "ar";
      utterance.rate = 0.96;
      utterance.pitch = 1.02;
      utterance.volume = 1;
      if (voice) utterance.voice = voice;
      utterance.onstart = () => {
        if (runId !== nexSpeechRun) synth.cancel();
      };
      utterance.onerror = event => {
        if (runId === nexSpeechRun && !["canceled", "interrupted"].includes(event.error)) {
          console.warn("NEX speech playback error:", event.error);
          toast("تعذر إكمال تشغيل الصوت. حاول الاستماع مرة أخرى.");
        }
      };
      synth.speak(utterance);
    });
  };

  synth.cancel();
  // مهلة قصيرة بعد cancel تمنع بعض متصفحات Android من إسقاط أول مقطع.
  setTimeout(() => {
    if (runId !== nexSpeechRun) return;
    if (synth.getVoices().length) {
      startSpeaking();
    } else {
      const onVoices = () => {
        if (runId !== nexSpeechRun) return;
        synth.removeEventListener?.("voiceschanged", onVoices);
        startSpeaking();
      };
      synth.addEventListener?.("voiceschanged", onVoices, { once: true });
      setTimeout(onVoices, 1200);
    }
  }, 120);
}
function addSpeakButton(bubble, text) {
  if (!("speechSynthesis" in window)) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "speak-reply";
  button.textContent = "🔊 استمع للرد";
  button.setAttribute("aria-label", "استمع إلى رد NEX صوتياً");
  button.addEventListener("click", () => speakReply(text));
  bubble.appendChild(button);
}
function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 4500);
}
function addCopyButton(bubble, text) {
  bubble.querySelector(".copy-message")?.remove();
  bubble.classList.add("has-copy");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy-message";
  button.textContent = "⧉ نسخ";
  button.setAttribute("aria-label", "نسخ رد NEX AI");
  button.addEventListener("click", () => copyMessageText(text));
  bubble.appendChild(button);
}
async function copyMessageText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(String(text || ""));
    } else {
      const field = document.createElement("textarea");
      field.value = String(text || "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      if (!copied) throw new Error("تعذر النسخ من هذا المتصفح.");
    }
    toast("تم نسخ نص الرسالة.");
  } catch (error) {
    toast(error.message || "تعذر نسخ الرسالة. حاول تحديد النص يدوياً.");
  }
}
function addMessage(role, text, citations = []) {
  $("welcome").hidden = true;
  const row = document.createElement("div"); row.className = "message " + role;
  const avatar = document.createElement("div"); avatar.className = "avatar"; avatar.textContent = role === "user" ? "أ" : "N";
  const bubble = document.createElement("div"); bubble.className = "bubble"; bubble.textContent = text;
  if (role === "assistant") addCopyButton(bubble, text);
  if (citations.length) {
    const box = document.createElement("div"); box.className = "citations";
    const title = document.createElement("div"); title.textContent = "المصادر"; box.appendChild(title);
    citations.forEach(item => {
      try {
        const url = new URL(item.url);
        if (!["http:", "https:"].includes(url.protocol)) return;
        const a = document.createElement("a"); a.href = url.href; a.target = "_blank"; a.rel = "noopener noreferrer";
        a.textContent = "↗ " + (item.title || url.hostname); box.appendChild(a);
      } catch {}
    });
    bubble.appendChild(box);
  }
  row.append(avatar, bubble); messagesEl.appendChild(row);
  $("chatArea").scrollTo({ top: $("chatArea").scrollHeight, behavior: "smooth" });
  return row;
}
function setBusy(value) {
  activeRequestCount = Math.max(0, activeRequestCount + (value ? 1 : -1));
  busy = activeRequestCount > 0;
  $("sendButton").disabled = false;
  $("sendButton").querySelector("span").textContent = "إرسال";
}
let imageGenerationMode = false;
let imageEditMode = false;
const DAILY_IMAGE_LIMIT = 3;
function imageUsageKey() {
  // Reset at Sudan local midnight; separate counters for signed-in users on this browser.
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Khartoum", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const date = parts.find(x => x.type === "year").value + "-" +
    parts.find(x => x.type === "month").value + "-" +
    parts.find(x => x.type === "day").value;
  const identity = nexUser?.uid || "guest-device";
  return "nex_image_usage_" + identity + "_" + date;
}
function getDailyImageCount() {
  try { return Number(localStorage.getItem(imageUsageKey()) || 0) || 0; }
  catch { return 0; }
}
function setImageGenerationMode(enabled) {
  imageGenerationMode = !!enabled;
  if (imageGenerationMode) setImageEditMode(false);
  const button = $("imageModeButton");
  if (!button) return;
  button.classList.toggle("active", imageGenerationMode);
  button.setAttribute("aria-pressed", String(imageGenerationMode));
  button.textContent = imageGenerationMode ? "✕ إلغاء الإنشاء" : "🎨 إنشاء صورة";
  input.placeholder = imageGenerationMode
    ? "صف الصورة التي تريد من NEX إنشاءها..."
    : imageEditMode ? "اكتب التعديل المطلوب على الصورة..."
    : "اكتب رسالتك إلى NEX AI...";
  if (imageGenerationMode) $("webSearch").checked = false;
}
function setImageEditMode(enabled) {
  imageEditMode = !!enabled;
  if (imageEditMode) setImageGenerationMode(false);
  const button = $("imageEditModeButton");
  if (!button) return;
  button.classList.toggle("active", imageEditMode);
  button.setAttribute("aria-pressed", String(imageEditMode));
  button.textContent = imageEditMode ? "✕ إلغاء التعديل" : "🪄 تعديل صورة";
  input.placeholder = imageEditMode
    ? "اكتب التعديل المطلوب، وأرفق صورة أولاً..."
    : imageGenerationMode ? "صف الصورة التي تريد من NEX إنشاءها..." : "اكتب رسالتك إلى NEX AI...";
}
async function prepareImageForEditing(dataUrl) {
  const source = new Image();
  await new Promise((resolve, reject) => {
    source.onload = resolve;
    source.onerror = () => reject(new Error("تعذر تجهيز الصورة للتعديل."));
    source.src = dataUrl;
  });
  const scale = Math.min(1, 512 / Math.max(source.naturalWidth, source.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
  canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("تعذر ضغط الصورة قبل التعديل.");
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("تعذر قراءة الصورة بعد تجهيزها."));
    reader.readAsDataURL(blob);
  });
}
async function sendImageEdit(prompt, sourceImage) {
  prompt = String(prompt || "").trim();
  if (!sourceImage) { toast("أرفق الصورة التي تريد تعديلها أولاً."); $("imageInput").click(); return; }
  if (!prompt) { toast("اكتب التعديل الذي تريده على الصورة."); input.focus(); return; }
  if (prompt.length > 900) { toast("اختصر وصف التعديل إلى 900 حرف."); return; }
  const used = getDailyImageCount();
  if (used >= DAILY_IMAGE_LIMIT) { toast("استخدمت الصور المجانية الثلاث لهذا اليوم. تتجدد الحصة يومياً."); return; }
  addMessage("user", "🪄 تعديل صورة: " + prompt);
  history.push({ role: "user", content: "🪄 تعديل صورة: " + prompt });
  persistConversation();
  input.value = ""; input.style.height = "auto"; setBusy(true);
  const pending = addMessage("assistant", "NEX يعدّل صورتك الآن...");
  pending.querySelector(".bubble").classList.add("typing");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);
  try {
    const image = await prepareImageForEditing(sourceImage);
    const response = await fetch("/api/image/edit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt, image }),
      signal: controller.signal,
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر تعديل الصورة.");
    if (typeof data.image !== "string" || !data.image) throw new Error("لم تصل الصورة المعدّلة.");
    const bubble = pending.querySelector(".bubble");
    bubble.textContent = "تم تعديل الصورة بنجاح ✨";
    bubble.classList.remove("typing");
    const imageElement = document.createElement("img");
    imageElement.className = "generated-image";
    imageElement.alt = "الصورة بعد تعديلها بواسطة NEX AI";
    imageElement.loading = "lazy";
    imageElement.src = "data:" + (data.mimeType || "image/jpeg") + ";base64," + data.image;
    bubble.appendChild(imageElement);
    const download = document.createElement("button");
    download.type = "button";
    download.className = "generated-image-download";
    download.textContent = "📲 حفظ الصورة في الهاتف";
    download.addEventListener("click", async () => {
      try {
        const raw = atob(data.image);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        const file = new File([bytes], "NEX-AI-edited-" + Date.now() + ".jpg", { type: data.mimeType || "image/jpeg" });
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: "صورة معدّلة من NEX AI" });
          toast("اختر المعرض أو الصور لحفظها.");
        } else {
          const url = URL.createObjectURL(file);
          const link = document.createElement("a");
          link.href = url; link.download = file.name;
          document.body.appendChild(link); link.click(); link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
          toast("تم تنزيل الصورة المعدّلة.");
        }
      } catch (error) {
        if (error?.name !== "AbortError") toast("تعذر حفظ الصورة. حاول التنزيل من Chrome.");
      }
    });
    bubble.appendChild(download);
    localStorage.setItem(imageUsageKey(), String(used + 1));
    const remaining = DAILY_IMAGE_LIMIT - used - 1;
    const note = document.createElement("small");
    note.className = "image-quota-note";
    note.textContent = "المتبقي اليوم: " + remaining + " من " + DAILY_IMAGE_LIMIT + " عمليات صور مجانية.";
    bubble.appendChild(note);
    history.push({ role: "assistant", content: "تم تعديل الصورة بنجاح. التعديل: " + prompt });
    persistConversation();
    clearSelectedImage();
    toast("تم تعديل الصورة. المتبقي اليوم: " + remaining);
  } catch (error) {
    const message = error.name === "AbortError" ? "استغرق تعديل الصورة وقتاً طويلاً. حاول مرة أخرى." : (error.message || "تعذر تعديل الصورة.");
    const bubble = pending.querySelector(".bubble");
    bubble.textContent = "تعذر تعديل الصورة: " + message;
    bubble.classList.remove("typing");
    bubble.style.borderColor = "#a85b68";
    toast(message);
    history.pop(); persistConversation();
  } finally {
    clearTimeout(timer);
    setBusy(false);
    input.focus();
  }
}

async function sendImageGeneration(prompt) {
  prompt = String(prompt || "").trim();
  if (!prompt) { toast("اكتب وصف الصورة أولاً."); input.focus(); return; }
  if (prompt.length > 900) { toast("اختصر وصف الصورة إلى 900 حرف."); return; }
  const used = getDailyImageCount();
  if (used >= DAILY_IMAGE_LIMIT) {
    toast("استخدمت الصور المجانية الثلاث لهذا اليوم. تتجدد الحصة يومياً.");
    return;
  }
  addMessage("user", "🎨 إنشاء صورة: " + prompt);
  history.push({ role: "user", content: "🎨 إنشاء صورة: " + prompt });
  persistConversation();
  input.value = ""; input.style.height = "auto"; setBusy(true);
  const pending = addMessage("assistant", "NEX ينشئ صورتك الآن... قد يستغرق ذلك بعض الوقت.");
  pending.querySelector(".bubble").classList.add("typing");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const response = await fetch("/api/image", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt }),
      signal: controller.signal,
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر إنشاء الصورة.");
    if (typeof data.image !== "string" || !data.image) throw new Error("وصل رد دون صورة.");
    const bubble = pending.querySelector(".bubble");
    bubble.textContent = "تم إنشاء الصورة بنجاح ✨";
    bubble.classList.remove("typing");
    const image = document.createElement("img");
    image.className = "generated-image";
    image.alt = "صورة أنشأها NEX AI";
    image.loading = "lazy";
    image.src = "data:" + (data.mimeType || "image/jpeg") + ";base64," + data.image;
    bubble.appendChild(image);
    const download = document.createElement("button");
    download.type = "button";
    download.className = "generated-image-download";
    download.textContent = "📲 حفظ الصورة في الهاتف";
    download.addEventListener("click", async () => {
      try {
        const raw = atob(data.image);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        const file = new File([bytes], "NEX-AI-image-" + Date.now() + ".jpg", { type: data.mimeType || "image/jpeg" });
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: "صورة من NEX AI" });
          toast("اختر تطبيق الصور أو المعرض من قائمة المشاركة لحفظها.");
        } else {
          const blobUrl = URL.createObjectURL(file);
          const link = document.createElement("a");
          link.href = blobUrl;
          link.download = file.name;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
          toast("تم تنزيل الصورة. ستجدها في مجلد التنزيلات.");
        }
      } catch (saveError) {
        if (saveError?.name !== "AbortError") toast("تعذر فتح خيارات حفظ الصورة. جرّب التنزيل من Chrome.");
      }
    });
    bubble.appendChild(download);
    localStorage.setItem(imageUsageKey(), String(used + 1));
    const remaining = DAILY_IMAGE_LIMIT - used - 1;
    const note = document.createElement("small");
    note.className = "image-quota-note";
    note.textContent = "المتبقي اليوم: " + remaining + " من " + DAILY_IMAGE_LIMIT + " صور مجانية.";
    bubble.appendChild(note);
    history.push({ role: "assistant", content: "تم إنشاء صورة بنجاح. الوصف: " + prompt });
    persistConversation();
    toast("تم إنشاء الصورة. المتبقي اليوم: " + remaining);
  } catch (error) {
    const message = error.name === "AbortError"
      ? "استغرق إنشاء الصورة وقتاً طويلاً. حاول مرة أخرى."
      : (error.message || "تعذر إنشاء الصورة.");
    const bubble = pending.querySelector(".bubble");
    bubble.textContent = "تعذر إنشاء الصورة: " + message;
    bubble.classList.remove("typing");
    bubble.style.borderColor = "#a85b68";
    toast(message);
    history.pop(); persistConversation();
  } finally {
    clearTimeout(timer);
    setBusy(false);
    input.focus();
  }
}

function parseNexReminderRequest(text) {
  const normalized = String(text || "")
    .normalize("NFKC")
    .replace(/[ً-ْـ]/g, "")
    .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .trim();
  // Accept direct reminder wording even if the user adds extra words before the time.
  const match = normalized.match(/(?:ذكرني|فكرني|ذكّرني|فكرني)[\s\S]*?بعد\s*(\d+)\s*(دقيقة|دقائق|دقيقه|دقايق|ساعة|ساعات|ساعه|يوم|أيام|ايام)/i);
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2];
  const multiplier = /دقيق/.test(unit) ? 1 : /ساع/.test(unit) ? 60 : 1440;
  const delayMinutes = amount * multiplier;
  if (!Number.isSafeInteger(delayMinutes) || delayMinutes < 1 || delayMinutes > 43200) return { error: "يمكن ضبط التذكير لمدة من دقيقة واحدة إلى 30 يوماً." };
  const reminderText = normalized.slice(match.index + match[0].length).replace(/^\s*(?:ب|ل|عن)?\s*/, "").trim() || "التذكير الذي طلبته";
  return { delayMinutes, message: reminderText.slice(0, 300) };
}

async function createNexReminder(text) {
  if (!nexUser) throw new Error("سجّل الدخول أولاً حتى نحفظ تذكيرك.");
  const parsed = parseNexReminderRequest(text);
  if (!parsed) return false;
  if (parsed.error) throw new Error(parsed.error);
  const idToken = await nexUser.getIdToken();
  const response = await fetch("/api/reminders", {
    method: "POST",
    headers: { "content-type": "application/json", "Authorization": "Bearer " + idToken },
    body: JSON.stringify({ message: parsed.message, delayMinutes: parsed.delayMinutes }),
    cache: "no-store"
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "تعذر حفظ التذكير.");
  const when = new Date(result.dueAt * 1000).toLocaleString("ar", { dateStyle: "medium", timeStyle: "short" });
  return "تم ضبط تذكيرك بنجاح 🔔\n" + parsed.message + "\nالموعد: " + when;
}


const NEX_PENDING_JOBS_KEY = "nex_pending_chat_jobs_v1";
function readPendingChatJobs() {
  try { const value = JSON.parse(localStorage.getItem(NEX_PENDING_JOBS_KEY) || "[]"); return Array.isArray(value) ? value : []; }
  catch { return []; }
}
function savePendingChatJobs(items) {
  try { localStorage.setItem(NEX_PENDING_JOBS_KEY, JSON.stringify(items.slice(-20))); } catch {}
}
function rememberPendingChatJob(job) {
  const items = readPendingChatJobs().filter(item => item.id !== job.id);
  items.push(job); savePendingChatJobs(items);
}
function forgetPendingChatJob(id) {
  savePendingChatJobs(readPendingChatJobs().filter(item => item.id !== id));
}
async function compressBackgroundImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = async () => {
      try {
        let width = image.naturalWidth, height = image.naturalHeight;
        const scale = Math.min(1, 1200 / Math.max(width, height));
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width; canvas.height = height;
        const context = canvas.getContext("2d");
        context.drawImage(image, 0, 0, width, height);
        let blob = null;
        for (const quality of [0.78, 0.68, 0.58, 0.48]) {
          blob = await new Promise(done => canvas.toBlob(done, "image/jpeg", quality));
          if (blob && blob.size <= 650 * 1024) break;
        }
        if (!blob || blob.size > 720 * 1024) {
          const smaller = document.createElement("canvas");
          smaller.width = Math.round(width * 0.75); smaller.height = Math.round(height * 0.75);
          smaller.getContext("2d").drawImage(canvas, 0, 0, smaller.width, smaller.height);
          blob = await new Promise(done => smaller.toBlob(done, "image/jpeg", 0.55));
        }
        if (!blob || blob.size > 720 * 1024) return reject(new Error("حجم الصورة ما زال كبيراً. اختر صورة أصغر."));
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("تعذر تجهيز الصورة للإرسال."));
        reader.readAsDataURL(blob);
      } catch (error) { reject(error); }
    };
    image.onerror = () => reject(new Error("تعذر قراءة الصورة المرفقة."));
    image.src = dataUrl;
  });
}
function formatBackgroundJobAnswer(job) {
  let answer = String(job?.answer || "");
  const citations = Array.isArray(job?.citations) ? job.citations : [];
  if (citations.length) {
    answer += "\n\nالمصادر:";
    citations.slice(0, 8).forEach((item, index) => {
      const url = String(item?.url || "");
      if (/^https?:\/\//i.test(url)) answer += "\n" + (index + 1) + ". " + String(item.title || url) + " — " + url;
    });
  }
  return answer;
}
async function createBackgroundChatJob(message, chatHistory, options = {}) {
  if (!nexUser) throw new Error("سجّل الدخول لاستخدام الردود في الخلفية.");
  const response = await fetch("/api/chat/jobs", {
    method: "POST",
    headers: { "content-type": "application/json", "Authorization": "Bearer " + await nexUser.getIdToken() },
    body: JSON.stringify({ message, history: chatHistory.slice(-10), image: options.image || undefined, webSearch: options.webSearch === true }),
    cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.id) throw new Error(data.error || "تعذر إرسال السؤال للمعالجة بالخلفية.");
  return data.id;
}
async function getBackgroundChatJob(id) {
  const response = await fetch("/api/chat/jobs/" + encodeURIComponent(id), {
    headers: { "Authorization": "Bearer " + await nexUser.getIdToken() }, cache: "no-store"
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "تعذر متابعة الرد.");
  return data;
}
async function waitForBackgroundChatJob(id, onComplete) {
  let lastError = null;
  for (let attempt = 0; attempt < 90; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 4000));
    if (!nexUser) return null;
    try {
      const job = await getBackgroundChatJob(id);
      lastError = null;
      if (job.status === "completed" && job.answer) { const answer = formatBackgroundJobAnswer(job); forgetPendingChatJob(id); onComplete(answer); return answer; }
      if (job.status === "failed") { forgetPendingChatJob(id); throw new Error(job.error || "تعذر إكمال الرد."); }
    } catch (error) {
      if (error.message && /تعذر إكمال الرد/.test(error.message)) throw error;
      lastError = error;
    }
  }
  if (lastError) console.warn("NEX background job is still pending; it will resume later.", lastError.message);
  return null;
}
async function resumePendingChatJobs() {
  if (!nexUser) return;
  const jobs = readPendingChatJobs();
  for (const job of jobs) {
    try {
      const status = await getBackgroundChatJob(job.id);
      if (status.status === "completed" && status.answer) {
        const conversation = conversations.find(item => item.id === job.conversationId);
        if (conversation && !conversation.messages.some(m => m.role === "assistant" && m.jobId === job.id)) {
          conversation.messages.push({ role: "assistant", content: formatBackgroundJobAnswer(status), jobId: job.id });
          conversation.updatedAt = Date.now();
          localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
          if (activeConversationId === job.conversationId) openConversation(job.conversationId);
        }
        forgetPendingChatJob(job.id);
      } else if (status.status === "failed") {
        forgetPendingChatJob(job.id);
        toast(status.error || "تعذر إكمال أحد الردود السابقة.");
      } else {
        waitForBackgroundChatJob(job.id, answer => {
          const conversation = conversations.find(item => item.id === job.conversationId);
          if (!conversation || conversation.messages.some(m => m.role === "assistant" && m.jobId === job.id)) return;
          conversation.messages.push({ role: "assistant", content: answer, jobId: job.id });
          conversation.updatedAt = Date.now();
          localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
          if (activeConversationId === job.conversationId) openConversation(job.conversationId);
        }).catch(error => console.warn("NEX background reply recovery:", error.message));
      }
    } catch (error) { console.warn("NEX pending job check:", error.message); }
  }
}

// Recover completed replies when a mobile app returns from background.
let nexLastRecoveryAt = 0;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !nexUser) return;
  const now = Date.now();
  if (now - nexLastRecoveryAt < 2500) return;
  nexLastRecoveryAt = now;
  resumePendingChatJobs();
});
window.addEventListener("pageshow", () => {
  if (nexUser) resumePendingChatJobs();
});

async function sendMessage(text) {
  text = String(text || "").trim();
  const imageForRequest = selectedImageData;
  if (imageEditMode) {
    if (busy) return;
    return sendImageEdit(text, imageForRequest);
  }
  if (imageGenerationMode && !imageForRequest) {
    if (busy) return;
    return sendImageGeneration(text);
  }
  if (!text && !imageForRequest) return;
  if (!imageForRequest && text) {
    const reminderIntent = parseNexReminderRequest(text);
    if (reminderIntent) {
      addMessage("user", text);
      history.push({ role: "user", content: text });
      persistConversation();
      input.value = ""; input.style.height = "auto"; setBusy(true);
      const pendingReminder = addMessage("assistant", "NEX يضبط التذكير...");
      try {
        const confirmation = await createNexReminder(text);
        pendingReminder.querySelector(".bubble").textContent = confirmation;
        history.push({ role: "assistant", content: confirmation });
        persistConversation();
      } catch (error) {
        pendingReminder.querySelector(".bubble").textContent = "تعذر ضبط التذكير: " + (error.message || "حاول مجدداً.");
        toast(error.message || "تعذر ضبط التذكير.");
      } finally { setBusy(false); input.focus(); }
      return;
    }
  }
  const visibleUserText = text || "📷 صورة مرفقة — يرجى تحليلها.";
  // Render both bubbles immediately before doing any persistence or network work.
  addMessage("user", visibleUserText);
  input.value = ""; input.style.height = "auto";
  const pending = addMessage("assistant", "NEX يفكر...");
  pending.querySelector(".bubble").classList.add("typing");
  setBusy(true);
  history.push({ role: "user", content: visibleUserText });
  persistConversation();
  const chatHistory = history.slice(0, -1);
  try {
    // Use the direct chat endpoint for the fastest foreground response.
    const chatHeaders = { "content-type": "application/json" };
    if (nexUser) chatHeaders.Authorization = "Bearer " + await nexUser.getIdToken();
    const response = await fetch("/api/chat", {
      method: "POST", headers: chatHeaders,
      body: JSON.stringify({ message: text, image: imageForRequest || undefined, history: chatHistory, webSearch: $("webSearch").checked }),
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = data.providerStatus ? " (رمز الخدمة: " + data.providerStatus + ")" : "";
      throw new Error((data.error || "حدث خطأ أثناء إرسال الرسالة.") + detail);
    }
    if (typeof data.answer !== "string" || !data.answer.trim()) throw new Error("وصل رد فارغ من الخادم. أعد المحاولة.");
    pending.querySelector(".bubble").textContent = data.answer;
    pending.querySelector(".bubble").classList.remove("typing");
    addCopyButton(pending.querySelector(".bubble"), data.answer);
    addSpeakButton(pending.querySelector(".bubble"), data.answer);
    if (autoSpeakReplies) speakReply(data.answer);
    if (data.citations?.length) {
      const box = document.createElement("div"); box.className = "citations";
      const title = document.createElement("div"); title.textContent = "المصادر"; box.appendChild(title);
      data.citations.forEach(item => {
        try { const u = new URL(item.url); if (!["http:","https:"].includes(u.protocol)) return;
          const a = document.createElement("a"); a.href = u.href; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = "↗ " + (item.title || u.hostname); box.appendChild(a);
        } catch {}
      });
      pending.querySelector(".bubble").appendChild(box);
    }
    history.push({ role: "assistant", content: data.answer }); persistConversation();
    if (imageForRequest) clearSelectedImage();
  } catch (error) {
    const message = error.name === "AbortError" ? "انتهت مهلة الاتصال بعد 58 ثانية. تحقق من الخادم ثم أعد المحاولة." : (error.message || "تعذر الاتصال بالخادم.");
    const bubble = pending.querySelector(".bubble");
    bubble.textContent = "تعذر الحصول على الرد: " + message;
    bubble.classList.remove("typing");
    bubble.style.borderColor = "#a85b68";
    toast(message);
    history.pop(); persistConversation();
  } finally { setBusy(false); input.focus(); }
}

function clearSelectedImage() {
  selectedImageData = null; selectedImageFile = null;
  $("imageInput").value = "";
  $("imagePreview").hidden = true;
  $("previewImage").removeAttribute("src");
  $("imageName").textContent = "";
}
$("imageModeButton").addEventListener("click", () => setImageGenerationMode(!imageGenerationMode));
$("imageEditModeButton").addEventListener("click", () => setImageEditMode(!imageEditMode));
$("attachButton").addEventListener("click", () => $("imageInput").click());
$("imageInput").addEventListener("change", () => {
  const file = $("imageInput").files?.[0];
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    clearSelectedImage(); toast("اختر صورة JPG أو PNG أو WEBP فقط."); return;
  }
  if (file.size > 4 * 1024 * 1024) {
    clearSelectedImage(); toast("حجم الصورة أكبر من 4 ميغابايت. اختر صورة أصغر."); return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    selectedImageData = String(reader.result || "");
    selectedImageFile = file;
    $("previewImage").src = selectedImageData;
    $("imageName").textContent = file.name;
    $("imagePreview").hidden = false;
  };
  reader.onerror = () => toast("تعذر قراءة الصورة من الهاتف.");
  reader.readAsDataURL(file);
});
$("removeImage").addEventListener("click", clearSelectedImage);

form.addEventListener("submit", e => { e.preventDefault(); sendMessage(input.value); });
input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 170) + "px"; });
input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
document.querySelectorAll(".suggestion").forEach(button => button.addEventListener("click", () => sendMessage(button.dataset.prompt)));
$("newChat").addEventListener("click", () => { history = []; activeConversationId = null; messagesEl.replaceChildren(); $("welcome").hidden = false; $("sidebar").classList.remove("open"); input.focus(); });
const sidebar = $("sidebar");
const sidebarBackdrop = $("sidebarBackdrop");
function closeSidebar() {
  if (sidebar) sidebar.classList.remove("open");
  if (sidebarBackdrop) sidebarBackdrop.hidden = true;
}
function toggleSidebar() {
  if (!sidebar) return;
  const willOpen = !sidebar.classList.contains("open");
  sidebar.classList.toggle("open", willOpen);
  if (sidebarBackdrop) sidebarBackdrop.hidden = !willOpen;
}
$("menuButton").addEventListener("click", toggleSidebar);
$("sidebarClose").addEventListener("click", closeSidebar);
sidebarBackdrop?.addEventListener("click", closeSidebar);
document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeSidebar();
});

$("voiceReplyToggle").addEventListener("click", () => {
  autoSpeakReplies = !autoSpeakReplies;
  $("voiceReplyToggle").setAttribute("aria-pressed", String(autoSpeakReplies));
  $("voiceReplyToggle").textContent = autoSpeakReplies ? "🔊 الردود الصوتية مفعّلة" : "🔇 الردود الصوتية متوقفة";
  if (!autoSpeakReplies && "speechSynthesis" in window) window.speechSynthesis.cancel();
  toast(autoSpeakReplies ? "سأقرأ ردودي بصوت مسموع." : "تم إيقاف القراءة الصوتية التلقائية.");
});

$("voiceButton").addEventListener("click", () => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) return toast("الإملاء الصوتي غير مدعوم في هذا المتصفح. جرّب ميكروفون لوحة المفاتيح.");
  const recognition = new SpeechRecognition(); recognition.lang = "ar"; recognition.interimResults = false;
  recognition.onresult = event => { input.value = (input.value + " " + event.results[0][0].transcript).trim(); input.dispatchEvent(new Event("input")); };
  recognition.onerror = () => toast("لم نتمكن من التقاط الصوت. تحقق من إذن الميكروفون.");
  recognition.start();
});


let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  const button = $("installAppButton");
  if (button) button.hidden = false;
});
window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  const button = $("installAppButton");
  if (button) button.hidden = true;
  toast("تم تثبيت NEX AI على جهازك.");
});
const installButton = $("installAppButton");
if (installButton) installButton.addEventListener("click", async () => {
  if (!deferredInstallPrompt) {
    toast("من قائمة المتصفح اختر: إضافة إلى الشاشة الرئيسية أو تثبيت التطبيق.");
    return;
  }
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  installButton.hidden = true;
});

initNexAuth();
loadConversations();
fetch("/api/health").then(r => r.json()).then(data => {
  if (!data.apiKeyConfigured) toast("واجهة NEX جاهزة، لكن مفتاح Gemini يحتاج إلى ضبط في الخادم.");
}).catch(() => toast("تعذر فحص اتصال الخادم."));

restoreChat();
