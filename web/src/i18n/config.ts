/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'

import { convertDetectedLanguage } from './languages'
import en from './locales/en.json'
import fr from './locales/fr.json'
import ja from './locales/ja.json'
import ru from './locales/ru.json'
import vi from './locales/vi.json'
import zhTW from './locales/zh-TW.json'
import zhCN from './locales/zh.json'

const forkCustomTranslations = {
  en: {
    'Announcement #{{index}} has an invalid popup value':
      'Announcement #{{index}} has an invalid popup value',
    'Automatically display this announcement in a popup when users open the site':
      'Automatically display this announcement in a popup when users open the site',
    Popup: 'Popup',
    'Show as popup': 'Show as popup',
    'Bonus Balance': 'Bonus Balance',
    'Available bonus quota': 'Available bonus quota',
    Details: 'Details',
    'No bonus balance available': 'No bonus balance available',
    'Bonus Balance Details': 'Bonus Balance Details',
    'Active bonus grants ordered by earliest expiration':
      'Active bonus grants ordered by earliest expiration',
    'Granted At': 'Granted At',
    'Expires At': 'Expires At',
    'Remaining Quota': 'Remaining Quota',
    'Real Quota': 'Real Quota',
    'Bonus Quota': 'Bonus Quota',
    Target: 'Target',
    Bonus: 'Bonus',
    'Validity Period': 'Validity Period',
    '1 day': '1 day',
    '{{days}} days': '{{days}} days',
    'Invalid bonus expiration days': 'Invalid bonus expiration days',
    'Insufficient bonus quota': 'Insufficient bonus quota',
    'Cannot subtract more than current bonus quota':
      'Cannot subtract more than current bonus quota',
    'Failed to load bonus balance details':
      'Failed to load bonus balance details',
    'Balance {{amount}}': 'Balance {{amount}}',
    'Balance Statistics': 'Balance Statistics',
    'Site-wide Balance': 'Site-wide Balance',
    'Site-wide Bonus Balance': 'Bonus Balance',
    'Combined Available Balance': 'Combined Available Balance',
    'Negative user balances are excluded from the total':
      'Negative user balances are excluded from the total',
    'Active unexpired bonus quota across all users':
      'Active unexpired bonus quota across all users',
    'Failed to load balance statistics': 'Failed to load balance statistics',
  },
  zhCN: {
    'Announcement #{{index}} has an invalid popup value':
      '第{{index}}个公告的弹窗展示值不合法',
    'Automatically display this announcement in a popup when users open the site':
      '用户登录后打开网站时，自动以弹窗形式向未查看过的用户展示此公告',
    Popup: '弹窗展示',
    'Show as popup': '弹窗展示此公告',
    'Bonus Balance': '获赠余额',
    'Available bonus quota': '当前有效获赠额度',
    Details: '明细',
    'No bonus balance available': '当前无赠金',
    'Bonus Balance Details': '赠金明细',
    'Active bonus grants ordered by earliest expiration':
      '仅展示当前有效赠金，消费时优先消耗到期更早的赠金',
    'Granted At': '获赠时间',
    'Expires At': '失效时间',
    'Remaining Quota': '剩余额度',
    'Real Quota': '真实额度',
    'Bonus Quota': '获赠额度',
    Target: '对象',
    Bonus: '赠金',
    'Validity Period': '时效',
    '1 day': '1天',
    '{{days}} days': '{{days}}天',
    'Invalid bonus expiration days': '赠金时效参数无效',
    'Insufficient bonus quota': '有效赠金额度不足',
    'Cannot subtract more than current bonus quota':
      '扣减金额不能超过当前获赠额度',
    'Failed to load bonus balance details': '加载赠金明细失败',
    'Balance {{amount}}': '余额 {{amount}}',
    'Balance Statistics': '余额统计',
    'Site-wide Balance': '全站余额',
    'Site-wide Bonus Balance': '赠送余额',
    'Combined Available Balance': '合计可用余额',
    'Negative user balances are excluded from the total':
      '统计时已跳过负余额用户，不扣减总额',
    'Active unexpired bonus quota across all users':
      '全站用户当前有效未过期的赠送余额',
    'Failed to load balance statistics': '加载余额统计失败',
  },
  fr: {
    'Announcement #{{index}} has an invalid popup value':
      "L'annonce #{{index}} contient une valeur de fenêtre contextuelle invalide",
    'Automatically display this announcement in a popup when users open the site':
      'Afficher automatiquement cette annonce dans une fenêtre contextuelle lorsque les utilisateurs connectés ouvrent le site',
    Popup: 'Fenêtre contextuelle',
    'Show as popup': 'Afficher en fenêtre contextuelle',
    'Bonus Balance': 'Solde bonus',
    'Available bonus quota': 'Quota bonus disponible',
    Details: 'Détails',
    'No bonus balance available': 'Aucun solde bonus disponible',
    'Bonus Balance Details': 'Détails du solde bonus',
    'Active bonus grants ordered by earliest expiration':
      'Bonus actifs triés par date d’expiration la plus proche',
    'Granted At': 'Attribué le',
    'Expires At': 'Expire le',
    'Remaining Quota': 'Quota restant',
    'Real Quota': 'Quota réel',
    'Bonus Quota': 'Quota bonus',
    Target: 'Cible',
    Bonus: 'Bonus',
    'Validity Period': 'Durée de validité',
    '1 day': '1 jour',
    '{{days}} days': '{{days}} jours',
    'Invalid bonus expiration days': "Durée d'expiration du bonus invalide",
    'Insufficient bonus quota': 'Quota bonus insuffisant',
    'Cannot subtract more than current bonus quota':
      'Le montant à déduire ne peut pas dépasser le quota bonus actuel',
    'Failed to load bonus balance details':
      'Échec du chargement des détails du bonus',
    'Balance {{amount}}': 'Solde {{amount}}',
    'Balance Statistics': 'Statistiques de solde',
    'Site-wide Balance': 'Solde total du site',
    'Site-wide Bonus Balance': 'Solde bonus',
    'Combined Available Balance': 'Solde disponible cumulé',
    'Negative user balances are excluded from the total':
      'Les soldes négatifs sont exclus du total',
    'Active unexpired bonus quota across all users':
      'Solde bonus actif non expiré de tous les utilisateurs',
    'Failed to load balance statistics':
      'Échec du chargement des statistiques de solde',
  },
  ru: {
    'Announcement #{{index}} has an invalid popup value':
      'Объявление #{{index}} содержит недопустимое значение всплывающего окна',
    'Automatically display this announcement in a popup when users open the site':
      'Автоматически показывать это объявление во всплывающем окне, когда авторизованные пользователи открывают сайт',
    Popup: 'Всплывающее окно',
    'Show as popup': 'Показывать во всплывающем окне',
    'Bonus Balance': 'Бонусный баланс',
    'Available bonus quota': 'Доступная бонусная квота',
    Details: 'Подробнее',
    'No bonus balance available': 'Нет доступных бонусов',
    'Bonus Balance Details': 'Детали бонусного баланса',
    'Active bonus grants ordered by earliest expiration':
      'Активные бонусы отсортированы по ближайшему сроку истечения',
    'Granted At': 'Дата начисления',
    'Expires At': 'Действует до',
    'Remaining Quota': 'Остаток квоты',
    'Real Quota': 'Основная квота',
    'Bonus Quota': 'Бонусная квота',
    Target: 'Объект',
    Bonus: 'Бонус',
    'Validity Period': 'Срок действия',
    '1 day': '1 день',
    '{{days}} days': '{{days}} дн.',
    'Invalid bonus expiration days': 'Недопустимый срок действия бонуса',
    'Insufficient bonus quota': 'Недостаточно бонусной квоты',
    'Cannot subtract more than current bonus quota':
      'Сумма списания не может превышать текущую бонусную квоту',
    'Failed to load bonus balance details':
      'Не удалось загрузить детали бонусов',
    'Balance {{amount}}': 'Баланс {{amount}}',
    'Balance Statistics': 'Статистика баланса',
    'Site-wide Balance': 'Баланс сайта',
    'Site-wide Bonus Balance': 'Бонусный баланс',
    'Combined Available Balance': 'Общий доступный баланс',
    'Negative user balances are excluded from the total':
      'Отрицательные балансы пользователей не вычитаются из суммы',
    'Active unexpired bonus quota across all users':
      'Активный неистёкший бонусный баланс всех пользователей',
    'Failed to load balance statistics':
      'Не удалось загрузить статистику баланса',
  },
  ja: {
    'Announcement #{{index}} has an invalid popup value':
      'お知らせ #{{index}} のポップアップ設定値が無効です',
    'Automatically display this announcement in a popup when users open the site':
      'ログイン後にサイトを開いた際、未閲覧のユーザーへこのお知らせを自動的にポップアップ表示します',
    Popup: 'ポップアップ',
    'Show as popup': 'ポップアップ表示',
    'Bonus Balance': 'ボーナス残高',
    'Available bonus quota': '利用可能なボーナス枠',
    Details: '詳細',
    'No bonus balance available': '現在ボーナス残高はありません',
    'Bonus Balance Details': 'ボーナス残高の詳細',
    'Active bonus grants ordered by earliest expiration':
      '有効なボーナスを期限の早い順に表示しています',
    'Granted At': '付与日時',
    'Expires At': '有効期限',
    'Remaining Quota': '残り枠',
    'Real Quota': '通常枠',
    'Bonus Quota': 'ボーナス枠',
    Target: '対象',
    Bonus: 'ボーナス',
    'Validity Period': '有効期間',
    '1 day': '1日',
    '{{days}} days': '{{days}}日',
    'Invalid bonus expiration days': 'ボーナスの有効期間が無効です',
    'Insufficient bonus quota': 'ボーナス残高が不足しています',
    'Cannot subtract more than current bonus quota':
      '減算額は現在のボーナス残高を超えることはできません',
    'Failed to load bonus balance details':
      'ボーナス詳細の読み込みに失敗しました',
    'Balance {{amount}}': '残高 {{amount}}',
    'Balance Statistics': '残高統計',
    'Site-wide Balance': 'サイト全体残高',
    'Site-wide Bonus Balance': '付与残高',
    'Combined Available Balance': '合計利用可能残高',
    'Negative user balances are excluded from the total':
      'マイナス残高のユーザーは集計から除外されます',
    'Active unexpired bonus quota across all users':
      '全ユーザーの有効期限内の付与残高合計',
    'Failed to load balance statistics': '残高統計の読み込みに失敗しました',
  },
  vi: {
    'Announcement #{{index}} has an invalid popup value':
      'Thông báo #{{index}} có giá trị hiển thị bật lên không hợp lệ',
    'Automatically display this announcement in a popup when users open the site':
      'Tự động hiển thị thông báo này dưới dạng cửa sổ bật lên khi người dùng đã đăng nhập mở trang web',
    Popup: 'Bật lên',
    'Show as popup': 'Hiển thị dạng cửa sổ bật lên',
    'Bonus Balance': 'Số dư thưởng',
    'Available bonus quota': 'Hạn mức thưởng khả dụng',
    Details: 'Chi tiết',
    'No bonus balance available': 'Hiện không có số dư thưởng',
    'Bonus Balance Details': 'Chi tiết số dư thưởng',
    'Active bonus grants ordered by earliest expiration':
      'Các khoản thưởng còn hiệu lực, sắp xếp theo thời gian hết hạn sớm nhất',
    'Granted At': 'Thời gian nhận',
    'Expires At': 'Thời gian hết hạn',
    'Remaining Quota': 'Hạn mức còn lại',
    'Real Quota': 'Hạn mức thực',
    'Bonus Quota': 'Hạn mức thưởng',
    Target: 'Đối tượng',
    Bonus: 'Tiền thưởng',
    'Validity Period': 'Thời hạn',
    '1 day': '1 ngày',
    '{{days}} days': '{{days}} ngày',
    'Invalid bonus expiration days': 'Thời hạn thưởng không hợp lệ',
    'Insufficient bonus quota': 'Số dư thưởng không đủ',
    'Cannot subtract more than current bonus quota':
      'Số tiền trừ không thể vượt quá hạn mức thưởng hiện tại',
    'Failed to load bonus balance details': 'Không thể tải chi tiết thưởng',
    'Balance {{amount}}': 'Số dư {{amount}}',
    'Balance Statistics': 'Thống kê số dư',
    'Site-wide Balance': 'Tổng số dư hệ thống',
    'Site-wide Bonus Balance': 'Số dư tặng',
    'Combined Available Balance': 'Tổng số dư khả dụng',
    'Negative user balances are excluded from the total':
      'Số dư âm của người dùng được bỏ qua khi cộng tổng',
    'Active unexpired bonus quota across all users':
      'Tổng số dư tặng còn hiệu lực của tất cả người dùng',
    'Failed to load balance statistics': 'Không thể tải thống kê số dư',
  },
  zhTW: {
    'Announcement #{{index}} has an invalid popup value':
      '第{{index}}個公告的彈窗展示值無效',
    'Automatically display this announcement in a popup when users open the site':
      '使用者登入後開啟網站時，自動以彈窗形式向未查看過的使用者展示此公告',
    Popup: '彈窗展示',
    'Show as popup': '彈窗展示此公告',
    'Bonus Balance': '獲贈餘額',
    'Available bonus quota': '目前有效獲贈額度',
    Details: '明細',
    'No bonus balance available': '目前無贈金',
    'Bonus Balance Details': '贈金明細',
    'Active bonus grants ordered by earliest expiration':
      '僅顯示目前有效贈金，消費時優先消耗到期較早的贈金',
    'Granted At': '獲贈時間',
    'Expires At': '失效時間',
    'Remaining Quota': '剩餘額度',
    'Real Quota': '真實額度',
    'Bonus Quota': '獲贈額度',
    Target: '對象',
    Bonus: '贈金',
    'Validity Period': '時效',
    '1 day': '1天',
    '{{days}} days': '{{days}}天',
    'Invalid bonus expiration days': '贈金時效參數無效',
    'Insufficient bonus quota': '有效贈金額度不足',
    'Cannot subtract more than current bonus quota':
      '扣減金額不可超過目前獲贈額度',
    'Failed to load bonus balance details': '載入贈金明細失敗',
    'Balance {{amount}}': '餘額 {{amount}}',
    'Balance Statistics': '餘額統計',
    'Site-wide Balance': '全站餘額',
    'Site-wide Bonus Balance': '贈送餘額',
    'Combined Available Balance': '合計可用餘額',
    'Negative user balances are excluded from the total':
      '統計時已跳過負餘額使用者，不扣減總額',
    'Active unexpired bonus quota across all users':
      '全站使用者目前有效未過期的贈送餘額',
    'Failed to load balance statistics': '載入餘額統計失敗',
  },
} as const

export const resources = {
  en: {
    translation: {
      ...en.translation,
      ...forkCustomTranslations.en,
    },
  },
  zhCN: {
    translation: {
      ...zhCN.translation,
      ...forkCustomTranslations.zhCN,
    },
  },
  fr: {
    translation: {
      ...fr.translation,
      ...forkCustomTranslations.fr,
    },
  },
  ru: {
    translation: {
      ...ru.translation,
      ...forkCustomTranslations.ru,
    },
  },
  ja: {
    translation: {
      ...ja.translation,
      ...forkCustomTranslations.ja,
    },
  },
  vi: {
    translation: {
      ...vi.translation,
      ...forkCustomTranslations.vi,
    },
  },
  zhTW: {
    translation: {
      ...zhTW.translation,
      ...forkCustomTranslations.zhTW,
    },
  },
} as const

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    supportedLngs: ['en', 'zhCN', 'fr', 'ru', 'ja', 'vi', 'zhTW'],
    load: 'currentOnly',
    nsSeparator: false, // Allow literal colons in keys (e.g., URLs, labels)
    debug: import.meta.env.DEV,
    interpolation: {
      escapeValue: false, // not needed for react as it escapes by default
    },
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      // Browsers report `zh-CN`/`zh-TW`/`zh`; map them onto our `zhCN`/`zhTW`
      // codes (non-Chinese codes pass through for normal supportedLngs matching).
      convertDetectedLanguage,
    },
  })

export default i18n
