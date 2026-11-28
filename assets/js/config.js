/* إعدادات اختيارية.
   بعد نشر cinema-proxy-worker.js على Cloudflare، ضع رابط Worker هنا.
   الرابط نفسه يفعّل وسيط بيانات API وتحويل/تسليم البوسترات عبر CDN.
   اتركه فارغًا لاستخدام مصادر الصور مباشرة والوسطاء العامين للبيانات. */
window.CINEMA_PROXY = "https://cinema-archive.islamnew2040.workers.dev";
window.CINEMA_IMAGE_CDN = window.CINEMA_PROXY;
