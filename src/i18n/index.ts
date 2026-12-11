import { createContext, useContext } from 'react';
import { makeI18n, type I18n } from './core';

export * from './core';
export * from './load';
export const I18nCtx = createContext<I18n>(makeI18n('en'));
export const useI18n = () => useContext(I18nCtx);
