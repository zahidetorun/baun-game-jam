type Template = {
  label: string;
  vars: string[];
  /** Gövdede bulunması zorunlu değişken. */ required?: string;
  subject: string;
  body: string;
};
const t = (x: Template) => x;

export const EMAIL_TEMPLATES = {
  activation: t({
    label: "Hesap etkinleştirme",
    vars: ["ad", "baglanti", "sure"],
    required: "baglanti",
    subject: "Hesabınızı etkinleştirin",
    body: "Merhaba {{ad}},\n\nBAÜN Game Jam hesabınız açıldı. Parolanızı belirlemek için:\n{{baglanti}}\n\nBağlantı {{sure}} geçerlidir ve bir kez kullanılabilir.",
  }),
  // Adı bilerek içermez: kaydı başlatan kişi, başkasının adresine istediği metni göndertemesin.
  signup_code: t({
    label: "Kayıt kodu",
    vars: ["kod", "sure"],
    required: "kod",
    subject: "BAÜN Game Jam doğrulama kodunuz",
    body: "Merhaba,\n\nKaydınızı tamamlamak için doğrulama kodunuz: {{kod}}\n\nKod {{sure}} geçerlidir. Kayıt olmak istemediyseniz bir şey yapmanız gerekmez; kodu kimseyle paylaşmayın.",
  }),
  signup_exists: t({
    label: "Kayıt: hesap zaten var",
    vars: ["baglanti"],
    subject: "Bu e-postayla bir hesabınız var",
    body: "Merhaba,\n\nBu adresle kayıt olunmak istendi ama zaten bir hesabınız var. Giriş yapmak ya da parolanızı yenilemek için:\n{{baglanti}}\n\nBu isteği siz yapmadıysanız bir şey yapmanız gerekmez.",
  }),
  password_reset: t({
    label: "Parola sıfırlama",
    vars: ["ad", "baglanti", "sure"],
    required: "baglanti",
    subject: "Parola sıfırlama",
    body: "Merhaba {{ad}},\n\nYeni parola belirlemek için:\n{{baglanti}}\n\nBağlantı {{sure}} geçerlidir. Bu isteği siz yapmadıysanız bir şey yapmanız gerekmez.",
  }),
  application_link: t({
    label: "Başvuru bağlantısı",
    vars: ["etkinlik", "baglanti", "sure"],
    required: "baglanti",
    subject: "{{etkinlik}} başvuru bağlantınız",
    body: "Merhaba,\n\n{{etkinlik}} başvurunuzu açmak için:\n{{baglanti}}\n\nBağlantı {{sure}} geçerlidir ve bir kez kullanılabilir. Bu isteği siz yapmadıysanız bir şey yapmanız gerekmez.",
  }),
  application_received: t({
    label: "Başvuru alındı",
    vars: ["ad", "etkinlik", "son_tarih", "baglanti"],
    subject: "{{etkinlik}} başvurunuz alındı",
    body: "Merhaba {{ad}},\n\n{{etkinlik}} başvurunuz kaydedildi. Başvurunuzu {{son_tarih}} tarihine kadar değiştirebilirsiniz.\n\nDurumunu izlemek için: {{baglanti}}",
  }),
  accepted: t({
    label: "Kabul",
    vars: ["ad", "etkinlik", "son_tarih", "baglanti", "hesap"],
    required: "baglanti",
    subject: "{{etkinlik}}: kabul edildiniz",
    body: "Merhaba {{ad}},\n\n{{etkinlik}} başvurunuz kabul edildi. Yerinizi ayırmak için {{son_tarih}} tarihine kadar katılımınızı onaylayın:\n{{baglanti}}\n\n{{hesap}} Süre dolarsa yeriniz yedek listedeki adaya geçer.",
  }),
  waitlisted: t({
    label: "Yedek liste",
    vars: ["ad", "etkinlik", "kategori", "sira"],
    subject: "{{etkinlik}}: yedek listedesiniz",
    body: "Merhaba {{ad}},\n\n{{etkinlik}} başvurunuz yedek listeye alındı. {{kategori}} kategorisinde {{sira}}. sıradasınız. Yer açılırsa size e-postayla haber vereceğiz.",
  }),
  rejected: t({
    label: "Kabul edilmedi",
    vars: ["ad", "etkinlik"],
    subject: "{{etkinlik}}: başvuru sonucu",
    body: "Merhaba {{ad}},\n\n{{etkinlik}} için bu yıl size yer ayıramadık. Emeğiniz ve ilginiz için teşekkür ederiz. Sonraki etkinliklere yeniden başvurabilirsiniz.",
  }),
  invite_expired: t({
    label: "Onay süresi doldu",
    vars: ["ad", "etkinlik"],
    subject: "{{etkinlik}}: onay süresi doldu",
    body: "Merhaba {{ad}},\n\nKatılım onayı süresinde gelmediği için yeriniz yedek listeye açıldı.",
  }),
  application_reminder: t({
    label: "Başvuru hatırlatması",
    vars: ["etkinlik", "son_tarih", "baglanti"],
    subject: "{{etkinlik}}: başvurunuzu tamamlamadınız",
    body: "Merhaba,\n\n{{etkinlik}} başvurunuz henüz gönderilmedi. Son tarih {{son_tarih}}.\n\nForma dönmek için: {{baglanti}}",
  }),
  vote_link: t({
    label: "Oy doğrulama",
    vars: ["etkinlik", "oyun", "baglanti", "sure"],
    required: "baglanti",
    subject: "{{etkinlik}}: oyunuzu onaylayın",
    body: "Merhaba,\n\n{{oyun}} için verdiğiniz oyu onaylamak üzere:\n{{baglanti}}\n\nBağlantı {{sure}} geçerlidir. Oy vermediyseniz bir şey yapmanız gerekmez.",
  }),
  notification: t({
    label: "Bildirim ve duyuru",
    vars: ["ad", "baslik", "metin", "baglanti"],
    subject: "{{baslik}}",
    body: "Merhaba {{ad}},\n\n{{metin}}\n\nAyrıntılar: {{baglanti}}",
  }),
} as const;
export type TemplateKey = keyof typeof EMAIL_TEMPLATES;

/** Bilinmeyen değişken boş kalır; değerler yeniden yorumlanmaz, yani değişken içinden değişken çağrılamaz. */
export const fillTemplate = (text: string, vars: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => (Object.hasOwn(vars, key) ? vars[key]! : ""));
