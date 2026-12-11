import { createContext, useContext } from 'react';
import { makeI18n, type I18n } from './core';

export * from './core';
export const I18nCtx = createContext<I18n>(makeI18n('ru'));
export const useI18n = () => useContext(I18nCtx);
