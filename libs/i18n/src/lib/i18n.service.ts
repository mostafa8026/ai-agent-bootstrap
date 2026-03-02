import { Inject, Injectable } from '@nestjs/common';
import {
  createTranslatorFactory,
  resolveLang,
  SupportedLang,
  TranslationBundles,
} from './translator';
import { I18N_BUNDLES } from './tokens';

@Injectable()
export class I18nService {
  private readonly translatorFactory: ReturnType<typeof createTranslatorFactory<Record<string, string>>>;

  constructor(
    @Inject(I18N_BUNDLES)
    bundles?: TranslationBundles<Record<string, string>>,
  ) {
    if (!bundles) {
      throw new Error('I18n bundles are required. Pass bundles via I18nModule.forRoot.');
    }
    this.translatorFactory = createTranslatorFactory(bundles);
  }

  translatorForLang(lang: SupportedLang) {
    return this.translatorFactory(lang);
  }

  translatorFor(code?: string) {
    return this.translatorForLang(resolveLang(code));
  }

  t(key: string, vars?: Record<string, string | number>, code?: string) {
    return this.translatorFor(code)(key, vars);
  }
}
