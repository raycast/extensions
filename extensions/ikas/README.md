# ikas

[ikas](https://ikas.com) mağazanın siparişlerini ve ürünlerini ara, bugünün satışlarını menü çubuğunda gör; paneli açmadan.

> Bu resmi bir eklenti değildir. ikas tarafından yapılmamış, onaylanmamış ve desteklenmemektedir.

## Komutlar

- **Sipariş Ara**: siparişi numarası, müşteri adı ya da e-postasıyla bul. Durum, ödeme, tarih, etiket ve satış kanalına göre filtrele. Takip numarasını, teslimat adresini, telefonu ya da e-postayı kopyala, kargo takip sayfasını aç. Siparişi kargoya hazır ya da gönderildi olarak işaretle, takip numarası gir, teslim edildi yap, zaman akışına not ekle. Listedeki siparişleri adres ve ürünleriyle tek seferde kopyala. Sağ panelde hangi bilgilerin görüneceğini eklentinin ayarlarından seçebilirsin.
- **Ürün Ara**: ad, SKU ya da barkodla ara; her varyantın fiyatını ve stok konumlarına göre stoğunu gör, ürün sayfasını aç. Az stoklu ve stokta olmayan ürünleri listele, varyantın stoğunu ve fiyatını güncelle.
- **Müşteri Ara**: müşteriyi adı, e-postası ya da telefonuyla bul; sipariş sayısı, toplam harcama, ortalama sepet ve tüm siparişleri.
- **Satış Raporu**: bugün, bu hafta ve bu ayın cirosu, sipariş sayısı ve ortalama sepeti, önceki dönemin aynı süresine göre değişimle. Ayın en çok satan ürünleri.
- **Bugünün Satışları**: bugünkü sipariş sayısı menü çubuğunda; ciro, son siparişler, kargo bekleyenler ve yanıt bekleyen iptal ve iade talepleri. 10 dakikada bir yenilenir; yeni sipariş ve talep gelince macOS bildirimi gösterir.

## Kurulum

Eklenti mağazana, kendi ikas panelinde oluşturduğun özel bir uygulama üzerinden bağlanır. Neleri yapabileceğini o uygulamaya verdiğin izinler belirler; mağazada değişiklik yapan her işlem bir formdan ya da onay penceresinden geçer. Bir komutu ilk açtığında kısa bir form adım adım yol gösterir:

1. Mağaza adını (`.myikas.com`'dan önceki kısım) yaz ve `⌘O`'ya bas. ikas'ta **Uygulamalar > Uygulamalarım > Özel Uygulamalar** açılır.
2. Yeni bir özel uygulama oluştur. **Erişim İzinleri** bölümünde şunları işaretle:

   | Bölüm | Görüntüleme | Düzenleme |
   |---|---|---|
   | Ürünler | Zorunlu | Stok ve fiyat güncellemek için |
   | Siparişler | Zorunlu | Kargoya vermek, durum değiştirmek ve not eklemek için |
   | Müşteriler | Müşteri Ara için | Gerekmez |

   Kampanyalar, Envanter ve Online Mağaza izinleri gerekmez. İzinleri sonradan değiştirirsen eklentiyi yeniden bağlaman gerekmez.
3. **Client ID** ve **Client Secret**'ı forma yapıştır, **Bağlan**'a bas. ikas secret'ı yalnızca bir kez gösterir.

Eklenti bilgileri kaydetmeden önce bağlantıyı ve izinleri dener; eksik bir şey varsa ne olduğunu söyler.

Bilgiler ve erişim anahtarı Raycast'in şifreli yerel deposunda tutulur ve yalnızca `api.myikas.com`'a gönderilir. Silmek için işlem menüsünden **Mağaza Bağlantısını Kes**'i kullan.
