import type { Locale } from './config';

import enCommon from '../../locales/en/common.json';
import enPages from '../../locales/en/pages.json';
import enPrograms from '../../locales/en/programs.json';
import enForms from '../../locales/en/forms.json';
import enArticles from '../../locales/en/articles.json';
import enLegal from '../../locales/en/legal.json';
import enOpportunities from '../../locales/en/opportunities.json';
import enCookies from '../../locales/en/cookies.json';

import ruCommon from '../../locales/ru/common.json';
import ruPages from '../../locales/ru/pages.json';
import ruPrograms from '../../locales/ru/programs.json';
import ruForms from '../../locales/ru/forms.json';
import ruArticles from '../../locales/ru/articles.json';
import ruLegal from '../../locales/ru/legal.json';
import ruOpportunities from '../../locales/ru/opportunities.json';
import ruCookies from '../../locales/ru/cookies.json';

import esCommon from '../../locales/es/common.json';
import esPages from '../../locales/es/pages.json';
import esPrograms from '../../locales/es/programs.json';
import esForms from '../../locales/es/forms.json';
import esArticles from '../../locales/es/articles.json';
import esLegal from '../../locales/es/legal.json';
import esOpportunities from '../../locales/es/opportunities.json';
import esCookies from '../../locales/es/cookies.json';

export interface Dictionary {
  common: typeof enCommon;
  pages: typeof enPages;
  programs: typeof enPrograms;
  forms: typeof enForms;
  articles: typeof enArticles;
  legal: typeof enLegal;
  opportunities: typeof enOpportunities;
  cookies: typeof enCookies;
}

export const dictionaries: Record<Locale, Dictionary> = {
  en: {
    common: enCommon,
    pages: enPages,
    programs: enPrograms,
    forms: enForms,
    articles: enArticles,
    legal: enLegal,
    opportunities: enOpportunities,
    cookies: enCookies,
  },
  ru: {
    common: ruCommon as typeof enCommon,
    pages: ruPages as typeof enPages,
    programs: ruPrograms as typeof enPrograms,
    forms: ruForms as typeof enForms,
    articles: ruArticles as typeof enArticles,
    legal: ruLegal as typeof enLegal,
    opportunities: ruOpportunities as typeof enOpportunities,
    cookies: ruCookies as typeof enCookies,
  },
  es: {
    common: esCommon as typeof enCommon,
    pages: esPages as typeof enPages,
    programs: esPrograms as typeof enPrograms,
    forms: esForms as typeof enForms,
    articles: esArticles as typeof enArticles,
    legal: esLegal as typeof enLegal,
    opportunities: esOpportunities as typeof enOpportunities,
    cookies: esCookies as typeof enCookies,
  },
};
