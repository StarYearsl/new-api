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

const popupAnnouncementTranslations = {
  en: {
    'Announcement #{{index}} has an invalid popup value':
      'Announcement #{{index}} has an invalid popup value',
    'Automatically display this announcement in a popup when users open the site':
      'Automatically display this announcement in a popup when users open the site',
    Popup: 'Popup',
    'Show as popup': 'Show as popup',
  },
  zhCN: {
    'Announcement #{{index}} has an invalid popup value':
      '第{{index}}个公告的弹窗展示值不合法',
    'Automatically display this announcement in a popup when users open the site':
      '用户登录后打开网站时，自动以弹窗形式向未查看过的用户展示此公告',
    Popup: '弹窗展示',
    'Show as popup': '弹窗展示此公告',
  },
  fr: {
    'Announcement #{{index}} has an invalid popup value':
      "L'annonce #{{index}} contient une valeur de fenêtre contextuelle invalide",
    'Automatically display this announcement in a popup when users open the site':
      'Afficher automatiquement cette annonce dans une fenêtre contextuelle lorsque les utilisateurs connectés ouvrent le site',
    Popup: 'Fenêtre contextuelle',
    'Show as popup': 'Afficher en fenêtre contextuelle',
  },
  ru: {
    'Announcement #{{index}} has an invalid popup value':
      'Объявление #{{index}} содержит недопустимое значение всплывающего окна',
    'Automatically display this announcement in a popup when users open the site':
      'Автоматически показывать это объявление во всплывающем окне, когда авторизованные пользователи открывают сайт',
    Popup: 'Всплывающее окно',
    'Show as popup': 'Показывать во всплывающем окне',
  },
  ja: {
    'Announcement #{{index}} has an invalid popup value':
      'お知らせ #{{index}} のポップアップ設定値が無効です',
    'Automatically display this announcement in a popup when users open the site':
      'ログイン後にサイトを開いた際、未閲覧のユーザーへこのお知らせを自動的にポップアップ表示します',
    Popup: 'ポップアップ',
    'Show as popup': 'ポップアップ表示',
  },
  vi: {
    'Announcement #{{index}} has an invalid popup value':
      'Thông báo #{{index}} có giá trị hiển thị bật lên không hợp lệ',
    'Automatically display this announcement in a popup when users open the site':
      'Tự động hiển thị thông báo này dưới dạng cửa sổ bật lên khi người dùng đã đăng nhập mở trang web',
    Popup: 'Bật lên',
    'Show as popup': 'Hiển thị dạng cửa sổ bật lên',
  },
  zhTW: {
    'Announcement #{{index}} has an invalid popup value':
      '第{{index}}個公告的彈窗展示值無效',
    'Automatically display this announcement in a popup when users open the site':
      '使用者登入後開啟網站時，自動以彈窗形式向未查看過的使用者展示此公告',
    Popup: '彈窗展示',
    'Show as popup': '彈窗展示此公告',
  },
} as const

export const resources = {
  en: {
    translation: {
      ...en.translation,
      ...popupAnnouncementTranslations.en,
    },
  },
  zhCN: {
    translation: {
      ...zhCN.translation,
      ...popupAnnouncementTranslations.zhCN,
    },
  },
  fr: {
    translation: {
      ...fr.translation,
      ...popupAnnouncementTranslations.fr,
    },
  },
  ru: {
    translation: {
      ...ru.translation,
      ...popupAnnouncementTranslations.ru,
    },
  },
  ja: {
    translation: {
      ...ja.translation,
      ...popupAnnouncementTranslations.ja,
    },
  },
  vi: {
    translation: {
      ...vi.translation,
      ...popupAnnouncementTranslations.vi,
    },
  },
  zhTW: {
    translation: {
      ...zhTW.translation,
      ...popupAnnouncementTranslations.zhTW,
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
