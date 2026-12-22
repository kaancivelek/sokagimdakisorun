# Dağıtım — Render ve çevrimdışı demo

Gerekçe ve kabul edilen sınırlar: [ADR-0007](decisions/ADR-0007-render-deployment.md). Tanım dosyası: [`render.yaml`](../render.yaml).

## 1. Render'a ilk kurulum

1. `render.yaml` GitHub'da varsayılan dalda (`main`) olmalıdır.
2. [dashboard.render.com](https://dashboard.render.com) → GitHub ile giriş → **New → Blueprint** → `sokagimdakisorun` deposu.
3. Render iki gizli değer sorar (depoya, sohbete veya e-postaya yazmayın):
   - `Seed__AdminEmail`: panel yöneticisinin e-postası
   - `Seed__AdminPassword`: en az 12 karakter; büyük/küçük harf, rakam ve sembol
4. **Apply.** Üç kaynak oluşur: `sokagimdakisorun-db`, `sokagimdakisorun-api`, `sokagimdakisorun-panel`. Migration'lar ve temsilî demo verisi API açılışında yüklenir.
5. Panel adresi: `sokagimdakisorun-panel` servis sayfasındaki `https://….onrender.com`.

Parola politikası sağlanmazsa API açılmaz; nedeni servis günlüğündedir.

## 2. Doğrulama listesi

- [ ] `https://<api>/health/ready` → `Healthy`
- [ ] Panelde giriş → Özet ekranı ve 5 örnek kayıt
- [ ] Kabul senaryoları (10/10 beklenir; `APP_SECRET` = API servisindeki `WhatsApp__AppSecret`):
  ```powershell
  $env:API_URL='https://<api>.onrender.com'; $env:APP_SECRET='<...>'; $env:ADMIN_EMAIL='<...>'; $env:ADMIN_PASSWORD='<...>'
  node tools/acceptance/scenarios.mjs
  ```
  Temsilî kayıtlar oluşturur; sunum verisini temiz tutmak istiyorsanız sunumdan önce değil, kurulumdan hemen sonra çalıştırın.

## 3. Sunum günü

1. **10 dakika önce** iki servisi uyandırın: önce `https://<api>/health/ready`, sonra panel adresi. API uyurken panel "bağlanılamadı" hatası verir; uyanması yaklaşık bir dakika sürer.
2. Panelde giriş yapın ve sekmeyi açık bırakın.
3. Canlı konuşma: `./tools/whatsapp-simulator/run-demo.ps1 -BaseUrl https://<api>.onrender.com -AppSecret <...> -StepDelaySeconds 4`
4. **İnternet yoksa** aynı sistem yerelde (Docker Desktop açıkken; imajları bir gün önce derleyin):
   ```powershell
   docker compose --profile demo up -d --build
   ./tools/whatsapp-simulator/run-demo.ps1 -AppSecret local-dev-app-secret
   ```
   Panel: `http://localhost:3000`. Giriş bilgileri `.env` içindeki `Seed__*` değerleridir.

## 4. Ücretsiz planın sınırları

| Sınır | Etkisi | Ne yapılır |
|---|---|---|
| 15 dk hareketsizlikte uyku | İlk istek ~1 dk sürer, açık oturum düşer | Sunumdan önce uyandırın |
| Kalıcı disk yok | Yeniden başlatmadan sonra eski fotoğraflar açılmaz | Fotoğraflı başvuruyu canlı yapın; kalıcılık için ücretli plan + disk |
| Veritabanı 30 gün sonra dolar | Demo erişilemez olur | **Kurulum tarihini not edin**; sunumdan en fazla 3–4 hafta önce kurun |

Ücretli plana geçişte diske bağlanan dizin `Media__RootPath` ile verilir ve imajdaki kök olmayan kullanıcı için yazılabilir olmalıdır; bu yol **denenmedi**.

## 5. Yedekleme

Demo verisi temsilîdir ve açılışta yeniden üretilir; yedek alınmaz. Gerçek kullanımda veritabanı (`pg_dump`) ve medya dizini **ayrı ayrı** yedeklenmeli, geri yükleme denenmelidir.

## 6. Gerçek WhatsApp

Meta hesabı mesaj gönderebilir duruma gelince: API servisinde `WhatsApp__Provider=CloudApi`; `WhatsApp__AccessToken` (kalıcı sistem kullanıcısı anahtarı), `WhatsApp__AppSecret`, `WhatsApp__VerifyToken`, `WhatsApp__PhoneNumberId`, `WhatsApp__GraphApiVersion`. Meta'daki Callback URL: `https://<api>.onrender.com/api/integrations/whatsapp/webhook`. Geçersiz anahtar yüzünden gönderilemeyen mesajlar kuyrukta bekler, anahtar yenilenip servis yeniden başlayınca en geç 15 dakika içinde gider (24 saatlik pencere kapanmadıysa).

Bu modda simülatörü ve kabul senaryolarını **çalıştırmayın**; gerçek mesaj göndermeyi denerler.

## 7. Zararsız günlük satırları

İlk açılışta boş veritabanında `Failed executing DbCommand … migration_id` (EF Core geçmiş tablosunu yoklar) ve `libgssapi_krb5.so.2: cannot open shared object file` (kullanılmayan Kerberos desteği) görünür.
