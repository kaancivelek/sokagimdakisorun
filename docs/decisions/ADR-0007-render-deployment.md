# ADR-0007 — Dağıtım ortamı: Railway yerine Render

| | |
|---|---|
| Durum | Kabul edildi |
| Tarih | 2026-12-23 |
| İlgili | [DEPLOYMENT](../DEPLOYMENT.md), [ARCHITECTURE §13](../ARCHITECTURE.md#13-deployment), [ADR-0002](ADR-0002-postgresql-data-ownership.md), [ADR-0004](ADR-0004-local-first-media-storage.md), [ADR-0006](ADR-0006-admin-panel-authentication.md) |

## Bağlam

Önceki dokümanlar bulut hedefi olarak Railway'i yazıyordu; hiç uygulanmadı. Proje sahibi hedefi **Render** olarak değiştirdi (2026-12-22). Ortamın amacı ders demosudur: tamamen temsilî veri, tek moderatör, düşük trafik, sıfır maliyet.

Render dokümanından doğrulanan ve kararı belirleyen kısıtlar (V-9, 2026-12-22, render.com/docs: `free`, `blueprint-spec`, `private-network`):

- Ücretsiz web servisi 15 dakika istek almazsa uyur; uyanması yaklaşık bir dakika sürer.
- Ücretsiz web servisine kalıcı disk bağlanamaz; dosya sistemi her yeniden başlatmada sıfırlanır.
- Ücretsiz PostgreSQL 1 GB'tır, çalışma alanı başına bir tanedir ve oluşturulduktan **30 gün sonra** süresi dolar (14 gün ek süre, sonra silinir). PostgreSQL 18 seçilebilir.
- Ücretsiz web servisi özel ağdan istek **alamaz** (gönderebilir). Pre-deploy komutu ücretli plandadır.

## Karar

1. **Topoloji değişmez:** panel, API (arka plan işleyicileri aynı süreçte) ve PostgreSQL. Tümü depodaki `render.yaml` ile tanımlıdır; panelden elle ayar yapılmaz.
2. **İki servis de Docker imajıyla çalışır.** Aynı imajlar `docker compose --profile demo` ile yerelde de çalışır: buluta çıkmadan doğrulama ve sunumda çevrimdışı yedek.
3. **Panel API'ye herkese açık HTTPS adresinden gider** (özel ağ kısıtı). API zaten varsayılan-reddet yetkilendirmeyle çalıştığı için güvenlik sınırı değişmez.
4. **Migration açılışta uygulanır** (`Database__ApplyMigrationsOnStartup=true`). Gerekçe: tek örnek çalışır, ücretsiz planda pre-deploy yoktur. Migration hatası açılışı durdurur; sağlık kontrolü geçmeyen sürüm yayına alınmaz.
5. **Ortam adı `Staging`'dir.** Demo verisi `Development` ve `Staging`'de yüklenebilir, `Production`'da asla. `Staging`'de geliştirme kolaylıkları (OpenAPI uç noktası) kapalıdır.
6. **Bağlantı dizesi:** Render `postgresql://…` adresi verir; Platform bunu Npgsql biçimine çevirir. Betikle dize birleştirilmez.

## Sonuçlar

Olumlu: maliyet yok; kurulum tek dosyadan tekrarlanabilir; yerel ve bulut aynı imajı kullanır.

Olumsuz ve kabul edilen:

- **Fotoğraflar ücretsiz planda kalıcı değildir.** Yeniden başlatmadan sonra kayıt kalır, görüntü açılmaz. Gerçek kullanım için ücretli plan + disk (`Media__RootPath` diske) veya object storage gerekir; `IMediaStorage` sınırı bunun için vardır.
- **Yeniden başlatma oturumları düşürür:** Data Protection anahtarları konteynerin içindedir. Kullanıcı yeniden giriş yapar; veri kaybı olmaz.
- **Uyku, WhatsApp webhook'unu geciktirebilir.** Gerçek WhatsApp bağlantısı için uyumayan (ücretli) plan önerilir.
- **IP başına hız sınırı** vekilin adresini görür; giriş sınırı pratikte tüm kullanıcılar için ortaktır (dakikada 10). Hesap kilitleme bundan etkilenmez.

## Değerlendirilen seçenekler

| Seçenek | Neden seçilmedi |
|---|---|
| Railway | Proje sahibi hedefi değiştirdi |
| Panel için Render'ın yerel Node çalışma zamanı | Yerelde aynı ortam kurulamaz; Docker ile fark ortadan kalkar |
| Fotoğrafları PostgreSQL'e yazmak | ADR-0004 ile çelişir; 1 GB sınırını hızla tüketir |
