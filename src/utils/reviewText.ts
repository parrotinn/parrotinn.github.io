import type { InnDataStore } from '../types/inn';

/** 評價數取整到十位再加「+」，例如 285 → 「280+ 則」 */
export const reviewCountText = (r: InnDataStore['googleReviews']) => `${Math.floor(r.totalReviews / 10) * 10}+ 則`;
