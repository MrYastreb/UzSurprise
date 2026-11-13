// src/pages/PartnerOfferPage.jsx
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const PARTNER_OFFER_CONTENT = {
  ru: {
    title: 'Договор присоединения (Оферта) для партнёров-продавцов',
    date: 'Редакция от 13 ноября 2026 г. • Платформа Surprise.uz',
    s1_title: '1. Предмет договора и статус сторон',
    s1_p1: <>1.1. Настоящий Договор присоединения определяет условия сотрудничества между оператором информационной платформы <strong>Surprise.uz</strong> (далее — «Платформа») и зарегистрированным субъектом предпринимательства — <strong>цветочным магазином / магазином подарков</strong> или индивидуальным предпринимателем (далее — «Партнёр» или «Продавец»).</>,
    s1_p2: '1.2. Платформа предоставляет Партнёру технические и информационно-посреднические услуги по размещению каталога товаров (витрины) на сайте и в приложении Surprise.uz, привлечению покупателей и передаче оформленных заказов.',
    s1_p3: '1.3. Регистрация магазина на Платформе, принятие условий настоящей Оферты и привязка банковской карты означают полное и безоговорочное присоединение Партнёра к настоящему Договору в соответствии со статьёй 365 Гражданского кодекса Республики Узбекистан.',
    s2_title: '2. Порядок расчётов с покупателями и выдача чеков',
    s2_p1: <>2.1. Оплата 100% стоимости заказа поступает от покупателя напрямую на <strong>корпоративную карту, карту ЯТТ, а в случае отсутствия таковой — на действующую банковскую карту владельца магазина</strong>, привязанную к торговому мерчанту Партнёра.</>,
    s2_p2: '2.2. Партнёр выступает непосредственным продавцом товара перед покупателем и обязуется самостоятельно формировать и передавать покупателю официальный электронный фискальный чек с QR-кодом ОФД на полную сумму покупки в соответствии с законодательством Республики Узбекистан.',
    s3_title: '3. Комиссионное вознаграждение и безакцептное списание (ATMOS)',
    s3_p1: <>3.1. За информационно-посреднические услуги Платформы Партнёр выплачивает Платформе вознаграждение в размере <strong>5% (пяти процентов)</strong> от общей стоимости каждого успешно доставленного заказа (статус заказа «Доставлен»). За отменённые до момента доставки заказы комиссия не начисляется.</>,
    s3_p2: <>3.2. Для автоматизации взаиморасчётов Партнёр обязуется при регистрации магазина привязать действующую банковскую карту (корпоративную карту, карту ЯТТ или карту владельца магазина) через платёжный сервис <strong>ATMOS</strong> с подтверждением по SMS-коду (токенизация карты).</>,
    s3_p3: <>3.3. Подписывая (акцептуя) настоящий Договор, Партнёр даёт Платформе безусловный акцепт (разрешение) на <strong>безакцептное автоматическое списание</strong> суммы накопленной комиссии (5%) с привязанной банковской карты через систему ATMOS Auto-payment согласно выставленным инвойсам (по графику или при достижении лимита задолженности).</>,
    s3_p4: <>3.4. В случае недостаточности денежных средств на привязанной карте в момент списания Партнёр соглашается на <strong>каскадное (частичное) погашение задолженности</strong>: система ATMOS списывает доступный остаток средств и автоматически удерживает оставшуюся сумму комиссии при последующих поступлениях денежных средств на карту Партнёра.</>,
    s3_p5: '3.5. При просрочке оплаты выставленного инвойса свыше 7 (семи) календарных дней Платформа вправе временно приостановить отображение витрины и товаров Партнёра до полного погашения задолженности.',
    s4_title: '4. Обязательства и ответственность Партнёра',
    s4_p1: '4.1. Партнёр обязуется поддерживать актуальность цен и наличия товаров в каталоге, обеспечивать свежесть цветов и качество подарочной продукции, соответствие букетов и товаров фотографиям и своевременную доставку заказов получателям.',
    s4_p2: '4.2. Партнёр несёт полную имущественную и юридическую ответственность перед покупателями за качество продукции, сроки доставки, согласование замен и осуществление возврата денежных средств при отмене заказа или обоснованной претензии.',
    backBtn: 'Вернуться назад'
  },
  uz: {
    title: 'Hamkor-sotuvçilar uçun qöşiliş şartnomasi (Oferta)',
    date: '13-noyabr 2026-yil tahriri • Surprise.uz platformasi',
    s1_title: '1. Şartnoma predmeti va tomonlarning maqomi',
    s1_p1: <>1.1. Uşbu Qöşiliş şartnomasi <strong>Surprise.uz</strong> axborot platformasi operatori (keyingi örinlarda — «Platforma») va röyxatdan ötgan tadbirkorlik subyekti — <strong>gul dökoni / sovğalar dökoni</strong> yoki yakka tartibdagi tadbirkor (keyingi örinlarda — «Hamkor» yoki «Sotuvçi») örtasidagi hamkorlik şartlarini belgilaydi.</>,
    s1_p2: '1.2. Platforma Hamkorga Surprise.uz sayti va ilovasida tovarlar katalogini (vitrina) joylaştiriş, xaridorlarni jalb qiliş va rasmiylaştirilgan buyurtmalarni yetkaziş böyiça texnik va axborot-vositaçilik xizmatlarini körsatadi.',
    s1_p3: '1.3. Platformada dökoni röyxatdan ötkaziş, uşbu Oferta şartlarini qabul qiliş va bank kartasini biriktiriş Özbekiston Respublikasi Fuqarolik kodeksining 365-moddasiga muvofiq Hamkorning uşbu Şartnomaga töliq va şartsiz qöşilişini anglatadi.',
    s2_title: '2. Xaridorlar bilan hisob-kitob qiliş va çek beriş tartibi',
    s2_p1: <>2.1. Buyurtma qiymatining 100% tölovi xaridordan töğridan-töğri Hamkorning savdo merçantiga biriktirilgan <strong>korporativ kartaga, YTT kartasiga, ular mavjud bölmasa — dökon egasining amaldagi bank kartasiga</strong> kelib tuşadi.</>,
    s2_p2: '2.2. Hamkor xaridor oldida tovarning bevosita sotuvçisi sifatida iştirok etadi va Özbekiston Respublikasi qonunçiligiga muvofiq xaridning töliq summasi uçun OFD QR-kodiga ega rasmiy elektron fiskal çekni mustaqil ravışda şakllantiriş va xaridorga taqdim etiş majburiyatini oladi.',
    s3_title: '3. Komissiya mukofoti va akseptsiz yeçib oliş (ATMOS)',
    s3_p1: <>3.1. Platformaning axborot-vositaçilik xizmatlari uçun Hamkor Platformaga muvaffaqiyatli yetkazib berilgan har bir buyurtma («Yetkazib berildi» statusi) umumiy qiymatining <strong>5% (beş foizi)</strong> miqdorida mukofot tölaydi. Yetkazib berilgunga qadar bekor qilingan buyurtmalar uçun komissiya hisoblanmaydi.</>,
    s3_p2: <>3.2. Özaro hisob-kitoblarni avtomatlaştiriş uçun Hamkor dökonni röyxatdan ötkazişda SMS-kod orqali tasdiqlangan holda (kartani tokenizatsiya qiliş) <strong>ATMOS</strong> tölov servisi orqali amaldagi bank kartasini (korporativ karta, YTT kartasi yoki dökon egasining kartasi) biriktiriş majburiyatini oladi.</>,
    s3_p3: <>3.3. Uşbu Şartnomani imzolaş (akseptlaş) orqali Hamkor Platformaga taqdim etilgan invoyslarga (jadval böyiça yoki qarzdorlik limitiga yetganda) muvofiq ATMOS Auto-payment tizimi orqali biriktirilgan bank kartasidan yığılgan komissiya summasini (5%) <strong>akseptsiz avtomatik yeçib olişga</strong> şartsiz ruxsat (aksept) beradi.</>,
    s3_p4: <>3.4. Yeçib oliş paytida biriktirilgan kartada mablağlar yetarli bölmasa, Hamkor <strong>qarzdorlikni kaskadli (qisman) qoplaşga</strong> rozilik bildiradi: ATMOS tizimi mavjud qoldiq mablağni yeçib oladi va Hamkor kartasiga keyingi pul tuşumlari kelib tuşganda komissiyaning qolgan qismini avtomatik ravışda uşlab qoladi.</>,
    s3_p5: '3.5. Taqdim etilgan invoys tölovi 7 (yetti) kalendar kundan ortiq keçiktirilgan taqdirda, Platforma qarzdorlik töliq qoplanmagunça Hamkor vitrinasi va tovarlarini körsatişni vaqtinça töxtatib qöyiş huquqiga ega.',
    s4_title: '4. Hamkorning majburiyatlari va javobgarligi',
    s4_p1: '4.1. Hamkor katalogdagi narxlar va tovarlar mavjudligining dolzarbligini ta’minlaş, gullarning yangiligi va sovğa mahsulotlarining sifatini, guldastalar va tovarlarning fotosuratlarga mosligini hamda buyurtmalarni qabul qiluvçilarga öz vaqtida yetkazib berilişini ta’minlaş majburiyatini oladi.',
    s4_p2: '4.2. Hamkor mahsulot sifati, yetkazib beriş muddatlari, almashtirişlarni kelişiş hamda buyurtma bekor qilinganda yoki asosli e’tiroz bildirilganda pul mablağlarini qaytarib beriş böyiça xaridorlar oldida töliq mulkiy va yuridik javobgarlikni öz zimmasiga oladi.',
    backBtn: 'Ortga qaytiş'
  },
  en: {
    title: 'Accession Agreement (Offer) for Partner Sellers',
    date: 'Edition of November 13, 2026 • Surprise.uz Platform',
    s1_title: '1. Subject of the Agreement and Status of the Parties',
    s1_p1: <>1.1. This Accession Agreement defines the terms of cooperation between the operator of the <strong>Surprise.uz</strong> information platform (hereinafter referred to as the "Platform") and a registered business entity — a <strong>flower shop / gift shop</strong> or individual entrepreneur (hereinafter referred to as the "Partner" or "Seller").</>,
    s1_p2: '1.2. The Platform provides the Partner with technical, information, and intermediary services for placing a product catalog (storefront) on the Surprise.uz website and app, attracting buyers, and transferring placed orders.',
    s1_p3: '1.3. Registering a store on the Platform, accepting the terms of this Offer, and linking a bank card signify the Partner’s full and unconditional accession to this Agreement in accordance with Article 365 of the Civil Code of the Republic of Uzbekistan.',
    s2_title: '2. Settlement Procedure with Buyers and Issuance of Receipts',
    s2_p1: <>2.1. Payment of 100% of the order value is transferred from the buyer directly to the <strong>corporate card, individual entrepreneur (IE) card, or in the absence thereof, to the active bank card of the store owner</strong> linked to the Partner’s merchant account.</>,
    s2_p2: '2.2. The Partner acts as the direct seller of the goods to the buyer and undertakes to independently generate and provide the buyer with an official electronic fiscal receipt with an OFD QR code for the full purchase amount in accordance with the legislation of the Republic of Uzbekistan.',
    s3_title: '3. Commission Fee and Direct Debit (ATMOS)',
    s3_p1: <>3.1. For the Platform’s information and intermediary services, the Partner pays the Platform a fee of <strong>5% (five percent)</strong> of the total value of each successfully delivered order (order status "Delivered"). No commission is charged for orders canceled prior to delivery.</>,
    s3_p2: <>3.2. To automate settlements, the Partner undertakes during store registration to link an active bank card (corporate card, IE card, or store owner’s card) via the <strong>ATMOS</strong> payment service with SMS code confirmation (card tokenization).</>,
    s3_p3: <>3.3. By signing (accepting) this Agreement, the Partner grants the Platform unconditional acceptance (permission) for <strong>direct automatic debiting</strong> of the accumulated commission amount (5%) from the linked bank card via the ATMOS Auto-payment system in accordance with issued invoices (on schedule or upon reaching the debt limit).</>,
    s3_p4: <>3.4. In the event of insufficient funds on the linked card at the time of debiting, the Partner agrees to <strong>cascading (partial) debt repayment</strong>: the ATMOS system debits the available balance and automatically withholds the remaining commission amount upon subsequent crediting of funds to the Partner’s card.</>,
    s3_p5: '3.5. If payment of an issued invoice is overdue by more than 7 (seven) calendar days, the Platform has the right to temporarily suspend the display of the Partner’s storefront and products until the debt is paid in full.',
    s4_title: '4. Obligations and Liability of the Partner',
    s4_p1: '4.1. The Partner undertakes to maintain up-to-date prices and product availability in the catalog, ensure the freshness of flowers and quality of gift products, compliance of bouquets and goods with photos, and timely delivery of orders to recipients.',
    s4_p2: '4.2. The Partner bears full property and legal liability to buyers for product quality, delivery times, coordination of replacements, and issuing refunds upon order cancellation or justified claims.',
    backBtn: 'Go Back'
  }
};

export default function PartnerOfferPage() {
  const navigate = useNavigate();
  const { i18n } = useTranslation();

  const currentLang = (i18n.language || 'ru').split('-')[0].toLowerCase();
  const content = PARTNER_OFFER_CONTENT[currentLang] || PARTNER_OFFER_CONTENT.ru;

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
          <p style={paragraphStyle}>{content.s3_p3}</p>
          <p style={paragraphStyle}>{content.s3_p4}</p>
          <p style={paragraphStyle}>{content.s3_p5}</p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>{content.s4_title}</h2>
          <p style={paragraphStyle}>{content.s4_p1}</p>
          <p style={paragraphStyle}>{content.s4_p2}</p>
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