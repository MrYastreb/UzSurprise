// src/pages/OfferPage.jsx
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const OFFER_CONTENT = {
  ru: {
    title: 'Публичная оферта на оказание информационных услуг и заказ товаров',
    date: 'Редакция от 13 ноября 2026 г. • Платформа Surprise.uz',
    s1_title: '1. Общие положения и статус Платформы',
    s1_p1: <>1.1. Настоящий документ является официальным публичным предложением (офертой) владельца информационной платформы <strong>Surprise.uz</strong> (далее — «Платформа») для физических и юридических лиц (далее — «Покупатель»).</>,
    s1_p2: <>1.2. Платформа <strong>Surprise.uz</strong> является исключительно информационно-посреднической площадкой (агентом), предоставляющей Покупателям техническую возможность выбора, бронирования и оформления заказов на цветы, букеты и подарочную продукцию у независимых партнёров — цветочных магазинов и индивидуальных предпринимателей (далее — «Продавец»).</>,
    s1_p3: '1.3. Оформляя заказ на сайте и устанавливая отметку согласия с настоящей Офертой, Покупатель принимает все её условия в полном объёме (акцепт оферты) в соответствии со статьёй 370 Гражданского кодекса Республики Узбекистан.',
    s2_title: '2. Стороны сделки купли-продажи',
    s2_p1: <>2.1. Договор розничной купли-продажи товара, а также договор на оказание услуг по его доставке заключаются <strong>напрямую между Покупателем и конкретным Продавцом</strong>, указанным в карточке выбранного товара и на странице оформления заказа.</>,
    s2_p2: '2.2. Платформа не является собственником реализуемых цветов и подарков, не осуществляет их хранение, сборку и непосредственную доставку, а также не выступает стороной, несущей имущественную ответственность по договору купли-продажи между Покупателем и Продавцом.',
    s3_title: '3. Порядок оплаты и выдача фискального чека',
    s3_p1: '3.1. Оплата полной стоимости заказа (товара и доставки) производится Покупателем в безналичной форме через подключённые платёжные системы напрямую на реквизиты (корпоративную карту, карту ЯТТ или мерчант-аккаунт) Продавца.',
    s3_p2: <>3.2. В соответствии с законодательством Республики Узбекистан об электронной коммерции обязанность по формированию и передаче Покупателю официального электронного фискального чека (с QR-кодом ОФД) на полную сумму покупки несёт <strong>Продавец</strong>.</>,
    s4_title: '4. Доставка, замена и возврат товара',
    s4_p1: '4.1. Сборку букета, согласование возможных сезонных замен цветов и доставку заказа Получателю в указанный интервал времени осуществляет Продавец.',
    s4_p2: '4.2. Все претензии, связанные со свежестью цветов, комплектацией заказа, опозданием курьера или требованием возврата денежных средств при отмене заказа, предъявляются Покупателем непосредственно Продавцу. Платформа оказывает информационное содействие в коммуникации между Покупателем и Продавцом для скорейшего урегулирования споров.',
    s5_title: '5. Персональные данные',
    s5_p1: '5.1. Акцептуя настоящую Оферту, Покупатель даёт согласие на обработку своих персональных данных (имя, номер телефона) и передачу данных Получателя (имя, телефон, адрес доставки) Продавцу и курьерской службе исключительно в целях исполнения оформленного заказа.',
    backBtn: 'Вернуться назад'
  },
  uz: {
    title: 'Axborot xizmatlarini ko‘rsatish va tovarlarga buyurtma berish bo‘yicha ommaviy oferta',
    date: '13-noyabr 2026-yil tahriri • Surprise.uz platformasi',
    s1_title: '1. Umumiy qoidalar va Platformaning maqomi',
    s1_p1: <>1.1. Ushbu hujjat <strong>Surprise.uz</strong> axborot platformasi egasining (keyingi o‘rinlarda — «Platforma») jismoniy va yuridik shaxslarga (keyingi o‘rinlarda — «Xaridor») taqdim etiladigan rasmiy ommaviy taklifi (ofertasi) hisoblanadi.</>,
    s1_p2: <>1.2. <strong>Surprise.uz</strong> platformasi faqatgina axborot-vositachilik maydonchasi (agent) bo‘lib, Xaridorlarga mustaqil hamkorlar — gul do‘konlari va yakka tartibdagi tadbirkorlardan (keyingi o‘rinlarda — «Sotuvchi») gul, guldasta va sovg‘a mahsulotlarini tanlash, band qilish va buyurtma berish uchun texnik imkoniyat yaratadi.</>,
    s1_p3: '1.3. Saytda buyurtma berish va ushbu Ofertaga rozilik belgisini qo‘yish orqali Xaridor O‘zbekiston Respublikasi Fuqarolik kodeksining 370-moddasiga muvofiq uning barcha shartlarini to‘liq hajmda qabul qiladi (oferta aksepti).',
    s2_title: '2. Oldi-sotdi bitimining tomonlari',
    s2_p1: <>2.1. Tovarning chakana oldi-sotdi shartnomasi, shuningdek uni yetkazib berish bo‘yicha xizmat ko‘rsatish shartnomasi <strong>bevosita Xaridor va tanlangan tovar kartochkasida hamda buyurtma berish sahifasida ko‘rsatilgan aniq Sotuvchi o‘rtasida</strong> tuziladi.</>,
    s2_p2: '2.2. Platforma sotilayotgan gullar va sovg‘alarning mulkdori hisoblanmaydi, ularni saqlash, yig‘ish va bevosita yetkazib berishni amalga oshirmaydi, shuningdek Xaridor va Sotuvchi o‘rtasidagi oldi-sotdi shartnomasi bo‘yicha mulkiy javobgar bo‘lgan tomon sifatida ishtirok etmaydi.',
    s3_title: '3. To‘lov tartibi va fiskal chek berish',
    s3_p1: '3.1. Buyurtmaning (tovar va yetkazib berishning) to‘liq qiymatini to‘lash Xaridor tomonidan ulangan to‘lov tizimlari orqali naqd pulsiz shaklda to‘g‘ridan-to‘g‘ri Sotuvchining rekvizitlariga (korporativ karta, YTT kartasi yoki merçant-akkauntiga) amalga oshiriladi.',
    s3_p2: <>3.2. O‘zbekiston Respublikasining elektron tijorat to‘g‘risidagi qonunchiligiga muvofiq xaridning to‘liq summasi uchun Xaridorga rasmiy elektron fiskal chekni (OFD QR-kodi bilan) shakllantirish va taqdim etish majburiyati <strong>Sotuvchi</strong> zimmasiga yuklatiladi.</>,
    s4_title: '4. Yetkazib berish, almashtirish va tovarni qaytarish',
    s4_p1: '4.1. Guldastani yig‘ish, gullarni mavsumiy almashtirish ehtimolini kelishish va buyurtmani ko‘rsatilgan vaqt oralig‘ida Qabul qiluvchiga yetkazib berishni Sotuvchi amalga oshiradi.',
    s4_p2: '4.2. Gullarning yangiligi, buyurtma komplektatsiyasi, kuryer kechikishi yoki buyurtma bekor qilinganda pul mablag‘larini qaytarish talabi bilan bog‘liq barcha e’tirozlar Xaridor tomonidan bevosita Sotuvchiga bildiriladi. Platforma nizolarni tezroq hal qilish uchun Xaridor va Sotuvchi o‘rtasidagi muloqotda axborot ko‘magi ko‘rsatadi.',
    s5_title: '5. Shaxsiy ma’lumotlar',
    s5_p1: '5.1. Ushbu Ofertani akseptlash orqali Xaridor o‘zining shaxsiy ma’lumotlarini (ism, telefon raqami) qayta ishlashga hamda Qabul qiluvchining ma’lumotlarini (ism, telefon, yetkazib berish manzili) faqat rasmiylashtirilgan buyurtmani bajarish maqsadida Sotuvchiga va kuryerlik xizmatiga taqdim etishga rozilik beradi.',
    backBtn: 'Ortga qaytish'
  },
  en: {
    title: 'Public Offer for Information Services and Ordering Goods',
    date: 'Edition of November 13, 2026 • Surprise.uz Platform',
    s1_title: '1. General Provisions and Platform Status',
    s1_p1: <>1.1. This document is an official public offer from the owner of the information platform <strong>Surprise.uz</strong> (hereinafter referred to as the "Platform") to individuals and legal entities (hereinafter referred to as the "Buyer").</>,
    s1_p2: <>1.2. The <strong>Surprise.uz</strong> platform is exclusively an information and intermediary marketplace (agent) providing Buyers with the technical capability to select, book, and place orders for flowers, bouquets, and gift products from independent partners — flower shops and individual entrepreneurs (hereinafter referred to as the "Seller").</>,
    s1_p3: '1.3. By placing an order on the website and checking the box agreeing to this Offer, the Buyer accepts all its terms in full (acceptance of the offer) in accordance with Article 370 of the Civil Code of the Republic of Uzbekistan.',
    s2_title: '2. Parties to the Purchase and Sale Transaction',
    s2_p1: <>2.1. The retail purchase and sale agreement for the goods, as well as the agreement for delivery services, are concluded <strong>directly between the Buyer and the specific Seller</strong> indicated on the selected product card and on the checkout page.</>,
    s2_p2: '2.2. The Platform is not the owner of the flowers and gifts sold, does not store, assemble, or directly deliver them, and does not act as a party bearing property liability under the purchase and sale agreement between the Buyer and the Seller.',
    s3_title: '3. Payment Procedure and Fiscal Receipt Issuance',
    s3_p1: '3.1. Payment of the full cost of the order (goods and delivery) is made by the Buyer in non-cash form through connected payment systems directly to the Seller’s details (corporate card, individual entrepreneur card, or merchant account).',
    s3_p2: <>3.2. In accordance with the e-commerce legislation of the Republic of Uzbekistan, the obligation to generate and provide the Buyer with an official electronic fiscal receipt (with an OFD QR code) for the full purchase amount rests with the <strong>Seller</strong>.</>,
    s4_title: '4. Delivery, Replacement, and Return of Goods',
    s4_p1: '4.1. Bouquet assembly, coordination of possible seasonal flower replacements, and delivery of the order to the Recipient within the specified time interval are carried out by the Seller.',
    s4_p2: '4.2. All claims related to the freshness of flowers, order completeness, courier delays, or requests for a refund upon order cancellation are submitted by the Buyer directly to the Seller. The Platform provides informational assistance in communication between the Buyer and the Seller for the prompt resolution of disputes.',
    s5_title: '5. Personal Data',
    s5_p1: '5.1. By accepting this Offer, the Buyer consents to the processing of their personal data (name, phone number) and the transfer of the Recipient’s data (name, phone, delivery address) to the Seller and the courier service solely for the purpose of fulfilling the placed order.',
    backBtn: 'Go Back'
  }
};

export default function OfferPage() {
  const navigate = useNavigate();
  const { i18n } = useTranslation();

  // Определяем текущий язык ('ru', 'uz' или 'en'), по умолчанию 'ru'
  const currentLang = (i18n.language || 'ru').split('-')[0].toLowerCase();
  const content = OFFER_CONTENT[currentLang] || OFFER_CONTENT.ru;

  const sectionStyle = {
    marginBottom: '24px'
  };

  const headingStyle = {
    fontSize: '1.2rem',
    fontWeight: '600',
    color: '#222',
    marginBottom: '10px',
    borderLeft: '4px solid #e91e63',
    paddingLeft: '10px'
  };

  const paragraphStyle = {
    fontSize: '0.98rem',
    color: '#444',
    lineHeight: '1.6',
    marginBottom: '10px'
  };

  return (
    <div style={{ padding: '2rem', maxWidth: '850px', margin: '0 auto' }}>
      <div style={{ backgroundColor: '#fff', padding: '30px', borderRadius: '8px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
        <h1 style={{ fontSize: '1.8rem', marginBottom: '8px', color: '#333', textAlign: 'center' }}>
          {content.title}
        </h1>
        <p style={{ textAlign: 'center', color: '#777', fontSize: '0.9rem', marginBottom: '30px' }}>
          {content.date}
        </p>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>{content.s1_title}</h2>
          <p style={paragraphStyle}>{content.s1_p1}</p>
          <p style={paragraphStyle}>{content.s1_p2}</p>
          <p style={paragraphStyle}>{content.s1_p3}</p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>{content.s2_title}</h2>
          <p style={paragraphStyle}>{content.s2_p1}</p>
          <p style={paragraphStyle}>{content.s2_p2}</p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>{content.s3_title}</h2>
          <p style={paragraphStyle}>{content.s3_p1}</p>
          <p style={paragraphStyle}>{content.s3_p2}</p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>{content.s4_title}</h2>
          <p style={paragraphStyle}>{content.s4_p1}</p>
          <p style={paragraphStyle}>{content.s4_p2}</p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>{content.s5_title}</h2>
          <p style={paragraphStyle}>{content.s5_p1}</p>
        </div>

        <div style={{ marginTop: '30px', paddingTop: '20px', borderTop: '1px solid #eee', textAlign: 'center' }}>
          <button
            onClick={() => navigate(-1)}
            style={{
              backgroundColor: '#e91e63',
              color: 'white',
              border: 'none',
              padding: '12px 30px',
              borderRadius: '8px',
              cursor: 'pointer',
              fontSize: '1rem',
              fontWeight: '500'
            }}
          >
            {content.backBtn}
          </button>
        </div>
      </div>
    </div>
  );
}