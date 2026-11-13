// src/pages/PrivacyPage.jsx
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const PRIVACY_CONTENT = {
  ru: {
    title: 'Политика конфиденциальности и обработки персональных данных',
    date: 'Редакция от 13 ноября 2026 г. • Платформа Surprise.uz',
    s1_title: '1. Общие положения',
    s1_p1: <>1.1. Настоящая Политика конфиденциальности регулирует порядок сбора, хранения, обработки и защиты персональных данных пользователей и партнёров информационной платформы <strong>Surprise.uz</strong> в соответствии с Законом Республики Узбекистан «О персональных данных» № ЗРУ-547.</>,
    s1_p2: '1.2. Использование Платформы, оформление заказов, регистрация аккаунта или создание магазина означают безоговорочное согласие пользователя с настоящей Политикой.',
    s2_title: '2. Состав собираемых данных',
    s2_p1: <>2.1. <strong>Данные Покупателей:</strong> имя, номер телефона, адрес электронной почты, история заказов, а также данные Получателя подарка (имя, номер телефона, адрес и координаты доставки, текст открытки).</>,
    s2_p2: <>2.2. <strong>Данные Партнёров (магазинов):</strong> наименование магазина/субъекта предпринимательства, ИНН, контактный телефон, адрес точки, маска привязанной банковской карты и уникальный платёжный токен, формируемый платёжным провайдером ATMOS.</>,
    s2_p3: <>2.3. Платформа <strong>не хранит</strong> полные реквизиты банковских карт (номер карты, срок действия, CVV/PIN-коды). Все операции привязки карт и проведения платежей выполняются на защищённой стороне сертифицированных платёжных организаций (ATMOS, Payme, Click).</>,
    s3_title: '3. Цели обработки и передача данных третьим лицам',
    s3_p1: '3.1. Персональные данные обрабатываются исключительно для оформления и исполнения заказов, доставки товаров получателям, проведения взаиморасчётов и технической поддержки пользователей.',
    s3_p2: <>3.2. Для выполнения заказа Платформа передаёт необходимые контактные данные и адрес доставки конкретному <strong>Продавцу (магазину)</strong> и привлечённой им курьерской службе.</>,
    s3_p3: <>3.3. Для проведения прямой оплаты заказа и автоматического удержания комиссии платформы данные передаются по защищённым каналам авторизованным платёжным операторам (<strong>ATMOS</strong> и др.).</>,
    s4_title: '4. Защита и хранение данных',
    s4_p1: '4.1. Платформа принимает необходимые организационные и технические меры для защиты персональных данных от неправомерного доступа, изменения, раскрытия или уничтожения с использованием шифрования соединений (SSL/TLS) и разграничения прав доступа (RLS).',
    s4_p2: '4.2. Пользователь вправе в любой момент обновить свои данные в личном кабинете или направить запрос на удаление аккаунта и прекращение обработки персональных данных.',
    backBtn: 'Вернуться назад'
  },
  uz: {
    title: 'Maxfiylik siyosati va shaxsiy ma’lumotlarni qayta ishlash',
    date: '13-noyabr 2026-yil tahriri • Surprise.uz platformasi',
    s1_title: '1. Umumiy qoidalar',
    s1_p1: <>1.1. Uşbu Maxfiylik siyosati O‘zbekiston Respublikasining «Shaxsiy ma’lumotlar to‘g‘risida»gi 547-sonli Qonuniga muvofiq <strong>Surprise.uz</strong> axborot platformasi foydalanuvchilari va hamkorlarining shaxsiy ma’lumotlarini yig‘iş, saqlav, qayta işleş va himoya qiliş tartibini belgilaydi.</>,
    s1_p2: '1.2. Platformadan foydalaniş, buyurtmalarni rasmiylaştiriş, akkaunt röyxatdan ötkaziş yoki dökon ochiş foydalanuvchining uşbu Siyosatga şartsiz roziligini anglatadi.',
    s2_title: '2. Yig‘iladigan ma’lumotlar tarkibi',
    s2_p1: <>2.1. <strong>Xaridorlarning ma’lumotlari:</strong> ismi, telefon raqami, elektron pochta manzili, buyurtmalar tarixi, şuningdek sovg‘a Qabul qiluvchisining ma’lumotlari (ismi, telefon raqami, yetkazib beriş manzili va koordinatalari, ochiq xat matni).</>,
    s2_p2: <>2.2. <strong>Hamkorlarning (dökonlarning) ma’lumotlari:</strong> dökon / tadbirkorlik subyektining nomi, STIR (INN), aloqa telefoni, nuqta manzili, biriktirilgan bank kartasi maskasi va ATMOS tölov provayderi tomonidan şakllantiriladigan noyob tölov tokeni.</>,
    s2_p3: <>2.3. Platforma bank kartalarining tölariq rekvizitlarini (karta raqami, amal qiliş muddati, CVV/PIN-kodlar) <strong>saqlamaydi</strong>. Kartalarni biriktiriş va tölovlarni amalga oşıriş barcha operatsiyalari sertifikatlangan tölov tashkilotlarining (ATMOS, Payme, Click) xavfsiz tomonida bajariladi.</>,
    s3_title: '3. Qayta ishlash maqsadlari va ma’lumotlarni uchinchi shaxslarga uzatish',
    s3_p1: '3.1. Shaxsiy ma’lumotlar faqat buyurtmalarni rasmiylaştiriş va bajarish, tovarlarni qabul qiluvchilarga yetkazib beriş, özaro hisob-kitoblar va foydalanuvchilarga texnik yordam körsatiş maqsadida qayta işlanadi.',
    s3_p2: <>3.2. Buyurtmani bajarış uçun Platforma zarur aloqa ma’lumotlari va yetkazib beriş manzilini aniq <strong>Sotuvchiga (dökonga)</strong> va u jalb qilgan kuryerlik xizmatiga uzatadi.</>,
    s3_p3: <>3.3. Buyurtma uçun to‘g‘ridan-to‘g‘ri to‘lovni amalga oşıriş va platforma komissiyasini avtomatik ushlab qoliş uçun ma’lumotlar xavfsiz kanallar orqali vakolatli tölov operatorlariga (<strong>ATMOS</strong> va boshqalar) uzatiladi.</>,
    s4_title: '4. Ma’lumotlarni himoya qilish va saqlash',
    s4_p1: '4.1. Platforma ulanmalarni shifrlash (SSL/TLS) va kirish huquqlarini cheklash (RLS) yordamida shaxsiy ma’lumotlarni ruxsatsiz kirish, o‘zgartirish, oshkor qilish yoki yo‘q qilishdan himoya qilish uchun zarur tashkiliy va texnik chora-tadbirlarni ko‘radi.',
    s4_p2: '4.2. Foydalanuvchi istalgan vaqtda shaxsiy kabinetida o‘z ma’lumotlarini yangilash yoki akkauntni o‘chirish hamda shaxsiy ma’lumotlarni qayta ishlashni to‘xtatish bo‘yicha so‘rov yuborish huquqiga ega.',
    backBtn: 'Ortga qaytiş'
  },
  en: {
    title: 'Privacy Policy and Personal Data Processing',
    date: 'Edition of November 13, 2026 • Surprise.uz Platform',
    s1_title: '1. General Provisions',
    s1_p1: <>1.1. This Privacy Policy governs the procedure for collecting, storing, processing, and protecting personal data of users and partners of the <strong>Surprise.uz</strong> information platform in accordance with the Law of the Republic of Uzbekistan "The Personal Data" No. ZRU-547.</>,
    s1_p2: '1.2. The use of the Platform, placing orders, registering an account, or creating a store implies unconditional user consent to this Policy.',
    s2_title: '2. Composition of Collected Data',
    s2_p1: <>2.1. <strong>Buyer Data:</strong> name, phone number, email address, order history, as well as Gift Recipient data (name, phone number, delivery address and coordinates, postcard text).</>,
    s2_p2: <>2.2. <strong>Partner (Store) Data:</strong> name of the store/business entity, TIN, contact phone number, store address, masked linked bank card, and unique payment token generated by the ATMOS payment provider.</>,
    s2_p3: <>2.3. The Platform <strong>does not store</strong> full bank card details (card number, expiration date, CVV/PIN codes). All card linking and payment processing operations are performed on the secure side of certified payment organizations (ATMOS, Payme, Click).</>,
    s3_title: '3. Processing Purposes and Data Transfer to Third Parties',
    s3_p1: '3.1. Personal data is processed exclusively for placing and executing orders, delivering goods to recipients, mutual settlements, and user technical support.',
    s3_p2: <>3.2. To fulfill the order, the Platform transfers the necessary contact information and delivery address to the specific <strong>Seller (store)</strong> and the courier service engaged by it.</>,
    s3_p3: <>3.3. To make direct payment for the order and automatically withhold the platform commission, data is transmitted via secure channels to authorized payment operators (<strong>ATMOS</strong>, etc.).</>,
    s4_title: '4. Data Protection and Storage',
    s4_p1: '4.1. The Platform takes necessary organizational and technical measures to protect personal data from unauthorized access, alteration, disclosure, or destruction using connection encryption (SSL/TLS) and access control (RLS).',
    s4_p2: '4.2. The user has the right at any time to update their data in their personal account or send a request to delete the account and terminate the processing of personal data.',
    backBtn: 'Go Back'
  }
};

export default function PrivacyPage() {
  const navigate = useNavigate();
  const { i18n } = useTranslation();

  const currentLang = (i18n.language || 'ru').split('-')[0].toLowerCase();
  const content = PRIVACY_CONTENT[currentLang] || PRIVACY_CONTENT.ru;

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
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>{content.s2_title}</h2>
          <p style={paragraphStyle}>{content.s2_p1}</p>
          <p style={paragraphStyle}>{content.s2_p2}</p>
          <p style={paragraphStyle}>{content.s2_p3}</p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>{content.s3_title}</h2>
          <p style={paragraphStyle}>{content.s3_p1}</p>
          <p style={paragraphStyle}>{content.s3_p2}</p>
          <p style={paragraphStyle}>{content.s3_p3}</p>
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