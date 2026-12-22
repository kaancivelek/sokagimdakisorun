// Uçtan uca kabul senaryoları: çalışan bir API'ye (yerel demo veya Render) karşı, dışarıdan, yalnızca HTTP ile.
// Bağımlılık yok (Node 26). YALNIZCA `WhatsApp__Provider=Mock` ortamında çalıştırın: temsilî kayıtlar oluşturur.
//
//   API_URL=http://localhost:5180 APP_SECRET=... ADMIN_EMAIL=... ADMIN_PASSWORD=... node tools/acceptance/scenarios.mjs
//
// Güven sınırı: sahte sağlayıcıyla geçmesi gerçek WhatsApp'ın çalıştığını kanıtlamaz.
import assert from "node:assert/strict";
import { createHmac, randomBytes, randomInt } from "node:crypto";

const { API_URL = "http://localhost:5180", APP_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!APP_SECRET || !ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error("APP_SECRET, ADMIN_EMAIL ve ADMIN_PASSWORD gerekli.");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const newContact = () => `90555${randomInt(1_000_000, 9_999_999)}`;
const PIN = { type: "location", location: { latitude: 40.4103, longitude: 26.6709 } };
const PHOTO = { type: "image", image: { id: "demo-photo", mime_type: "image/jpeg" } };
const text = (body) => ({ type: "text", text: { body } });

async function api(method, path, { token, body, expect = 200 } = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  const raw = await response.text();
  assert.equal(response.status, expect, `${method} ${path} → ${response.status} ${raw.slice(0, 200)}`);
  return raw && /json/.test(response.headers.get("content-type") ?? "") ? JSON.parse(raw) : raw;
}

async function webhook(from, message, { id = `wamid.acc.${randomBytes(12).toString("hex")}`, secret = APP_SECRET, expect = 200 } = {}) {
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ id: "0", changes: [{ field: "messages", value: {
      messaging_product: "whatsapp",
      metadata: { display_phone_number: "905000000000", phone_number_id: "100000000000001" },
      contacts: [{ profile: { name: "Temsilî Vatandaş" }, wa_id: from }],
      messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), ...message }],
    } }] }],
  });
  const signature = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  const response = await fetch(`${API_URL}/api/integrations/whatsapp/webhook`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Hub-Signature-256": signature }, body,
  });
  assert.equal(response.status, expect);
  return id;
}

/** Mesajları sırayla gönderir; her birinin işlenmesi için kısa süre bekler (işleyici 1 sn aralıkla tarar). */
async function converse(from, ...messages) {
  for (const message of messages) {
    await webhook(from, message);
    await sleep(1500);
  }
}

async function eventually(probe, what, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Süre doldu: ${what}`);
    await sleep(500);
  }
}

const login = async (email, password) =>
  (await api("POST", "/api/v1/auth/login", { body: { email, password } })).accessToken;
const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
const findByText = async (needle) =>
  (await api("GET", "/api/v1/complaints?pageSize=100", { token: admin })).items.filter((c) => c.descriptionExcerpt.includes(needle));
const detail = (id, token = admin) => api("GET", `/api/v1/complaints/${id}`, { token });
const messages = async (id) => (await api("GET", `/api/v1/complaints/${id}/messages`, { token: admin })).messages;
async function command(id, action, body = {}, token = admin) {
  const { version } = await detail(id, token);
  return api("POST", `/api/v1/complaints/${id}/${action}`, { token, body: { version, ...body } });
}

/** Tam bir başvuru yapar, oluşan şikâyeti döner. */
async function submit(from, { photo = false, category = "1" } = {}) {
  const tag = randomBytes(4).toString("hex");
  await converse(from, text("merhaba"), text(category), text(`Kabul senaryosu ${tag}: kaldırım çökmüş (temsilî).`), PIN,
    photo ? PHOTO : text("atla"), text("1"));
  const [complaint] = await eventually(async () => {
    const found = await findByText(tag);
    return found.length > 0 && found;
  }, "şikâyet oluşması");
  return { ...complaint, tag };
}

const scenarios = {
  "KS-01 Vatandaş fotoğraflı başvuru yapar, tek şikâyet oluşur": async () => {
    const { id, tag } = await submit(newContact(), { photo: true });
    assert.equal((await findByText(tag)).length, 1);
    assert.equal((await detail(id)).status, "Submitted");
    const { items } = await api("GET", `/api/v1/complaints/${id}/attachments`, { token: admin }).then((r) => (Array.isArray(r) ? { items: r } : r));
    assert.equal(items.length, 1);
    await eventually(async () => (await messages(id)).some((m) => m.direction === "Outbound" && /SS-/.test(m.text ?? "")), "alındı bildirimi");
  },
  "KS-02 Onay mesajı iki kez iletilir, ikinci kayıt oluşmaz": async () => {
    const from = newContact();
    const tag = randomBytes(4).toString("hex");
    await converse(from, text("merhaba"), text("1"), text(`Kabul senaryosu ${tag}: çukur (temsilî).`), PIN, text("atla"));
    const id = await webhook(from, text("1"));
    await webhook(from, text("1"), { id });
    await sleep(4000);
    assert.equal((await findByText(tag)).length, 1);
  },
  "KS-03 Vatandaş özet adımında açıklamayı düzeltir": async () => {
    const from = newContact();
    const tag = randomBytes(4).toString("hex");
    await converse(from, text("merhaba"), text("1"), text("Yanlış yazılmış açıklama"), PIN, text("atla"), text("3"),
      text(`Kabul senaryosu ${tag}: düzeltilmiş açıklama (temsilî).`), text("1"));
    assert.equal((await eventually(async () => { const f = await findByText(tag); return f.length > 0 && f; }, "şikâyet")).length, 1);
  },
  "KS-04 Vatandaş iptal eder, şikâyet oluşmaz": async () => {
    const from = newContact();
    const tag = randomBytes(4).toString("hex");
    await converse(from, text("merhaba"), text("1"), text(`Kabul senaryosu ${tag}: vazgeçildi (temsilî).`), text("iptal"));
    assert.equal((await findByText(tag)).length, 0);
  },
  "KS-05 Şikâyet baştan sona yürütülür, geçmiş ve bildirimler oluşur": async () => {
    const { id } = await submit(newContact());
    const [unit] = await api("GET", "/api/v1/service-units", { token: admin }).then((r) => r.items ?? r);
    await command(id, "start-review");
    await command(id, "accept");
    await command(id, "assign", { serviceUnitId: unit.id });
    await command(id, "start-work");
    await command(id, "resolve", { reason: "Onarım tamamlandı", reporterNote: "Kaldırım onarıldı." });
    await command(id, "close");
    const { statusChanges } = await api("GET", `/api/v1/complaints/${id}/history`, { token: admin });
    assert.deepEqual(new Set(statusChanges.map((s) => s.toStatus)),
      new Set(["Submitted", "UnderReview", "Accepted", "Assigned", "InProgress", "Resolved", "Closed"]));
    await eventually(async () => (await messages(id)).some((m) => (m.text ?? "").includes("Kaldırım onarıldı.")), "çözüm bildirimi");
  },
  "KS-06 Moderatör bilgi ister, vatandaşın cevabı aynı şikâyete eklenir": async () => {
    const from = newContact();
    const { id, tag } = await submit(from);
    await command(id, "start-review");
    await command(id, "request-information", { reason: "Konum belirsiz", reporterNote: "Hangi binanın önü?" });
    await eventually(async () => (await messages(id)).some((m) => (m.text ?? "").includes("Hangi binanın önü?")), "bilgi isteği");
    await converse(from, text("Okulun tam karşısı."));
    await eventually(async () => (await detail(id)).status === "UnderReview", "incelemeye dönüş");
    const comments = await api("GET", `/api/v1/complaints/${id}/comments`, { token: admin }).then((r) => r.items ?? r);
    assert.ok(comments.some((c) => c.source === "WhatsApp" && c.body.includes("Okulun tam karşısı.")));
    assert.equal((await findByText(tag)).length, 1);
  },
  "KS-07 Moderatör başka birime atanmış şikâyeti göremez": async () => {
    const units = await api("GET", "/api/v1/service-units", { token: admin }).then((r) => r.items ?? r);
    const email = `ks-${randomBytes(4).toString("hex")}@example.test`;
    const password = `Ks-${randomBytes(12).toString("base64url")}-1a!`;
    const user = await api("POST", "/api/v1/users", { token: admin, expect: 201, body: { email, displayName: "Temsilî Moderatör", password } });
    await fetch(`${API_URL}/api/v1/service-units/${units[0].id}/members`, {
      method: "POST", headers: { Authorization: `Bearer ${admin}`, "Content-Type": "application/json" }, body: JSON.stringify({ userId: user.id }),
    }).then((r) => assert.ok(r.ok));
    const moderator = await login(email, password);
    const { id } = await submit(newContact());
    await command(id, "start-review");
    await command(id, "accept");
    await command(id, "assign", { serviceUnitId: units[1].id });
    await api("GET", `/api/v1/complaints/${id}`, { token: moderator, expect: 404 });
    await command(id, "assign", { serviceUnitId: units[0].id, reason: "Birim düzeltildi" });
    await api("GET", `/api/v1/complaints/${id}`, { token: moderator });
    await api("GET", "/api/v1/users", { token: moderator, expect: 403 });
    await api("PATCH", `/api/v1/users/${user.id}`, { token: admin, body: { status: "Suspended" } });
  },
  "KS-08 Eski sürümle yapılan işlem reddedilir (eşzamanlı düzenleme)": async () => {
    const { id } = await submit(newContact());
    const { version } = await detail(id);
    await api("POST", `/api/v1/complaints/${id}/start-review`, { token: admin, body: { version } });
    const problem = await api("POST", `/api/v1/complaints/${id}/accept`, { token: admin, body: { version }, expect: 409 });
    assert.equal(problem.code, "concurrency.conflict");
  },
  "KS-09 İzinsiz geçiş ve sahte imzalı webhook reddedilir": async () => {
    const { id } = await submit(newContact());
    const { version } = await detail(id);
    await api("POST", `/api/v1/complaints/${id}/close`, { token: admin, body: { version }, expect: 409 });
    await webhook(newContact(), text("merhaba"), { secret: "yanlis-anahtar", expect: 401 });
  },
  "KS-10 Oturumsuz erişim reddedilir": async () => {
    await api("GET", "/api/v1/complaints", { expect: 401 });
    await api("GET", "/api/v1/reports/summary", { expect: 401 });
  },
};

// Senaryolar birbirinden bağımsız vatandaşlar kullanır; birlikte çalışır.
const results = await Promise.all(Object.entries(scenarios).map(async ([name, run]) => {
  const start = Date.now();
  try {
    await run();
    return { name, ok: true, seconds: (Date.now() - start) / 1000 };
  } catch (error) {
    return { name, ok: false, seconds: (Date.now() - start) / 1000, error: error.message };
  }
}));
for (const r of results) console.log(`${r.ok ? "GEÇTİ " : "KALDI "} ${r.name} (${r.seconds.toFixed(1)} sn)${r.error ? `\n        ${r.error}` : ""}`);
const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} senaryo geçti — ${API_URL}`);
process.exitCode = passed === results.length ? 0 : 1;
