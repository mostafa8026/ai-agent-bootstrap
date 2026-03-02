import { DynamicModule, Module } from '@nestjs/common';
import { I18nService } from './i18n.service';
import { I18N_BUNDLES } from './tokens';
import { TranslationBundles } from './translator';

export type I18nModuleOptions = {
  bundles: TranslationBundles<Record<string, string>>;
};

@Module({})
export class I18nModule {
  static forRoot(options: I18nModuleOptions): DynamicModule {
    if (!options?.bundles) {
      throw new Error('I18nModule.forRoot requires bundles to be provided.');
    }
    return {
      module: I18nModule,
      providers: [
        {
          provide: I18N_BUNDLES,
          useValue: options.bundles,
        },
        I18nService,
      ],
      exports: [I18nService],
    };
  }
}
