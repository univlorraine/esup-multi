/*
 * Copyright ou © ou Copr. Université de Lorraine, (2022)
 *
 * Direction du Numérique de l'Université de Lorraine - SIED
 *  (dn-mobile-dev@univ-lorraine.fr)
 * JNESIS (contact@jnesis.com)
 *
 * Ce logiciel est un programme informatique servant à rendre accessible
 * sur mobile divers services universitaires aux étudiants et aux personnels
 * de l'université.
 *
 * Ce logiciel est régi par la licence CeCILL 2.1, soumise au droit français
 * et respectant les principes de diffusion des logiciels libres. Vous pouvez
 * utiliser, modifier et/ou redistribuer ce programme sous les conditions
 * de la licence CeCILL telle que diffusée par le CEA, le CNRS et INRIA
 * sur le site "http://cecill.info".
 *
 * En contrepartie de l'accessibilité au code source et des droits de copie,
 * de modification et de redistribution accordés par cette licence, il n'est
 * offert aux utilisateurs qu'une garantie limitée. Pour les mêmes raisons,
 * seule une responsabilité restreinte pèse sur l'auteur du programme, le
 * titulaire des droits patrimoniaux et les concédants successifs.
 *
 * À cet égard, l'attention de l'utilisateur est attirée sur les risques
 * associés au chargement, à l'utilisation, à la modification et/ou au
 * développement et à la reproduction du logiciel par l'utilisateur étant
 * donné sa spécificité de logiciel libre, qui peut le rendre complexe à
 * manipuler et qui le réserve donc à des développeurs et des professionnels
 * avertis possédant des connaissances informatiques approfondies. Les
 * utilisateurs sont donc invités à charger et à tester l'adéquation du
 * logiciel à leurs besoins dans des conditions permettant d'assurer la
 * sécurité de leurs systèmes et/ou de leurs données et, plus généralement,
 * à l'utiliser et à l'exploiter dans les mêmes conditions de sécurité.
 *
 * Le fait que vous puissiez accéder à cet en-tête signifie que vous avez
 * pris connaissance de la licence CeCILL 2.1, et que vous en avez accepté les
 * termes.
 */

import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  DOCUMENT,
  inject,
  Injector,
  OnDestroy,
  OnInit,
  Renderer2,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { FirebaseMessaging } from '@capacitor-firebase/messaging';
import { App } from '@capacitor/app';
import { Capacitor, PluginListenerHandle, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Device } from '@capacitor/device';
import { PushNotifications } from '@capacitor/push-notifications';
import { SplashScreen } from '@capacitor/splash-screen';
import { Badge } from '@capawesome/capacitor-badge';
import {
  IonApp,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonText,
  ModalController,
  Platform,
  PopoverController,
} from '@ionic/angular';
import { Actions } from '@ngneat/effects-ng';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { initializeApp } from 'firebase/app';
import { MatomoTracker } from 'ngx-matomo-client';
import { combineLatest, Observable, of } from 'rxjs';
import { distinctUntilChanged, filter, map, switchMap } from 'rxjs/operators';
import {
  currentLanguage$,
  features$,
  FeaturesService,
  isDarkTheme$,
  isFeatureStoreInitialized$,
  mfaPushAuth,
  mfaPushDesync,
  MultiTenantService,
  NavigationService,
  NetworkService,
  NotificationsService,
  PageLayout,
  PageLayoutService,
  ProjectModuleService,
  setIsDarkTheme,
  StatisticsService,
  statsUid$,
  tenantThemeApplied$,
  themeRepoInitialized$,
  userHadSetThemeInApp,
  userHadSetThemeInApp$,
} from '@multi/shared';
import { LayoutPage } from './layout/layout.page';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['../theme/app-theme/styles/app/app.component.scss'],
  imports: [
    CommonModule,
    TranslatePipe,
    LayoutPage,
    IonApp,
    IonCard,
    IonCardContent,
    IonCardHeader,
    IonCardTitle,
    IonText,
  ],
})
export class AppComponent implements OnInit, OnDestroy {
  private environment = inject<any>('environment' as any);
  private platform = inject(Platform);
  private translateService = inject(TranslateService);
  private pageLayoutService = inject(PageLayoutService);
  private navigationService = inject(NavigationService);
  private modalController = inject(ModalController);
  private popoverController = inject(PopoverController);
  private renderer = inject(Renderer2);
  private document = inject<Document>(DOCUMENT);
  private networkService = inject(NetworkService);
  private featuresService = inject(FeaturesService);
  private notificationsService = inject(NotificationsService);
  private statisticsService = inject(StatisticsService);
  private titleService = inject(Title);
  private router = inject(Router);
  private multiTenantService = inject(MultiTenantService);
  private injector = inject(Injector);
  private projectModuleService = inject(ProjectModuleService);
  private matomoTracker = inject(MatomoTracker);
  private actions = inject(Actions);

  public languages: string[] = [];
  public currentPageLayout$: Observable<PageLayout>;
  public isNothingToShow$: Observable<boolean>;
  private backButtonListener: Promise<PluginListenerHandle>;
  private appResumeListener: Promise<PluginListenerHandle>;
  private destroyRef = inject(DestroyRef);
  private prefersDark: MediaQueryList;
  private themeToApply: string;
  private defaultTheme: string;

  constructor() {
    this.initializeApp();
  }

  async ngOnInit() {
    this.titleService.setTitle(this.environment.appTitle);
    this.initializeBackButton();
    this.initializeAppResume();
    this.initializeTheme();
    this.handleBadge();

    if (!Capacitor.isNativePlatform() && this.environment.firebase) {
      this.initializeFirebase();
    }

    await this.initializeAppUpdateIfAvailable();
  }

  ngOnDestroy(): void {
    this.backButtonListener.then((listener) => listener.remove());
    this.appResumeListener.then((listener) => listener.remove());
    this.prefersDark.removeEventListener('change', this.handleColorSchemeChange);
  }

  private async initializeAppUpdateIfAvailable(): Promise<void> {
    try {
      // Hack permettant de checker si le module AppUpdateModule est importé ou pas dans le fichier
      // environment.ts
      const translatedModules = this.projectModuleService.getTranslatedProjectModules();
      if (!translatedModules.includes('app-update')) {
        return;
      }

      // eslint-disable-next-line @typescript-eslint/naming-convention
      const { AppUpdateService } = await import('@multi/app-update');
      const appUpdateService = this.injector.get(AppUpdateService, null);

      if (appUpdateService) {
        await appUpdateService.initialize();
      }
    } catch (error) {
      console.error('AppUpdateService not available:', error);
    }
  }

  private initializeBackButton(): void {
    this.backButtonListener = App.addListener('backButton', this.handleBackButton.bind(this));
  }

  private async handleBackButton(): Promise<void> {
    const popover = await this.popoverController.getTop();
    if (popover) {
      await popover.dismiss();
      return;
    }
    const modal = await this.modalController.getTop();
    if (modal) {
      await modal.dismiss();
      return;
    }
    this.navigationService.navigateBack();
  }

  private initializeAppResume(): void {
    // reload notifications when app is resumed (back to foreground)
    this.appResumeListener = App.addListener('resume', () =>
      this.notificationsService.loadNotifications(0, 10).subscribe(),
    );
  }

  private initializeTheme(): void {
    this.prefersDark = window.matchMedia('(prefers-color-scheme: dark)');
    this.prefersDark.addEventListener('change', this.handleColorSchemeChange);

    themeRepoInitialized$
      .pipe(
        filter((isInitialized: boolean) => isInitialized),
        switchMap(() => combineLatest([isDarkTheme$, userHadSetThemeInApp$, tenantThemeApplied$])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([isDarkTheme, userHadSetThemeInApplication, tenantThemeApplied]) => {
        if (!userHadSetThemeInApplication) {
          isDarkTheme = this.prefersDark.matches;
          setIsDarkTheme(isDarkTheme);
        }
        this.toggleDarkTheme(isDarkTheme);

        // Remove the current theme from the body
        if (this.themeToApply !== '') {
          this.disableTenantTheme(this.themeToApply);
        }

        // Assign the current theme
        this.themeToApply = tenantThemeApplied !== '' ? tenantThemeApplied : this.defaultTheme;

        // Add the current theme as a class for the body element
        if (this.themeToApply !== '') {
          this.enableTenantTheme(this.themeToApply);
        }
      });
  }

  private handleColorSchemeChange(mediaQuery: MediaQueryListEvent): void {
    if (!userHadSetThemeInApp()) {
      const shouldAdd = mediaQuery.matches;
      setIsDarkTheme(shouldAdd);
      this.toggleDarkTheme(shouldAdd);
    }
  }

  private toggleDarkTheme(isDarkTheme: boolean): void {
    this.renderer[isDarkTheme ? 'addClass' : 'removeClass'](document.body, 'dark');
    // The toolbar color may change with the theme: update the system bars style accordingly
    this.updateSystemBarsStyle();
  }

  private initializeApp(): void {
    this.initializeMatomo();
    this.initializeLanguage();
    this.initializeEmptyStateDetection();
    this.initializePageLayout();
    this.initializeSplashScreen();
    this.statisticsService.checkAndGenerateStatsUid();
    this.initializeDefaultTheme();
    this.handleTranslationsChangeForTenant();

    PushNotifications.addListener('pushNotificationActionPerformed', async ({ notification }) => {
      const action = notification.data['action'] || null;

      switch (action) {
        case 'auth': {
          const lt = notification.data['lt'] || null;

          if (lt) {
            this.actions.dispatch(mfaPushAuth({ lt }));
          }
          break;
        }
        case 'desync': {
          this.actions.dispatch(mfaPushDesync());
          break;
        }
        default: {
          this.router.navigateByUrl('/notifications');
        }
      }
    });
  }

  private initializeMatomo(): void {
    // On désactive les cookies, car on va utiliser le stats-uid présent en local storage
    this.matomoTracker.disableCookies();

    statsUid$
      .pipe(
        filter((uid) => !!uid),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((uid) => {
        this.matomoTracker.setUserId(uid);
      });
  }

  private initializeLanguage(): void {
    // Charge les langues disponibles à partir du paramètre 'language' dans le fichier d'environnement
    this.languages = this.environment.languages;
    this.translateService.addLangs(this.languages);
    // Observable permettant de mettre à jour le code language dans l'entête html et d'appliquer la langue choisie
    currentLanguage$
      .pipe(distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((language) => {
        // Mise à jour du langage dans l'application et dans l'attribut lang de l'élément HTML
        this.translateService.use(language || this.environment.defaultLanguage);
        this.document.documentElement.lang = language || this.environment.defaultLanguage;
      });
  }

  private initializeEmptyStateDetection(): void {
    const featuresIsEmpty$: Observable<boolean> = features$.pipe(map((val) => val.length === 0));
    this.isNothingToShow$ = isFeatureStoreInitialized$.pipe(
      filter((isInitialized: boolean) => isInitialized),
      switchMap(() => combineLatest([featuresIsEmpty$, this.networkService.isOnline$])),
      switchMap(([featuresIsEmpty, isOnline]) => {
        if (featuresIsEmpty && isOnline) {
          return this.featuresService.loadAndStoreFeatures().pipe(map(() => false));
        }
        return of(featuresIsEmpty || !isOnline);
      }),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    );
    this.isNothingToShow$.subscribe();
  }

  private initializePageLayout(): void {
    this.currentPageLayout$ = this.pageLayoutService.currentPageLayout$;
  }

  private initializeSplashScreen(): void {
    SplashScreen.show({
      showDuration: 1500,
      autoHide: true,
      fadeInDuration: 500,
    });
  }

  private updateSystemBarsStyle(): void {
    if (!Capacitor.isNativePlatform()) {
      return;
    }
    this.platform.ready().then(async () => {
      // Read on <body> (not <html>) so that the value redefined by body.dark is taken into account
      const toolbarColor = getComputedStyle(document.body)
        .getPropertyValue('--ion-toolbar-background')
        .trim();
      if (!/^#[0-9a-f]{6}$/i.test(toolbarColor)) {
        return;
      }
      const r = parseInt(toolbarColor.slice(1, 3), 16);
      const g = parseInt(toolbarColor.slice(3, 5), 16);
      const b = parseInt(toolbarColor.slice(5, 7), 16);
      const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

      await SystemBars.setStyle({
        style: luminance > 0.5 ? SystemBarsStyle.Light : SystemBarsStyle.Dark,
      });
    });
  }

  public async initializeFirebase(): Promise<void> {
    try {
      initializeApp(this.environment.firebase);
    } catch (error) {
      console.error('Error initializing Firebase:', error);
    }
  }

  /**
   * On iOs, the badge for the number of notification that is on the app icon is not well updated when the notifications
   * are read / deleted from the notification center, this function is used to fix that, by synchronizing the badge
   * with the number of notifications in notification center
   */
  private async handleBadge(): Promise<void> {
    const deviceInfo = await Device.getInfo();
    if (deviceInfo.platform !== 'ios' || !(await Badge.isSupported())) {
      return;
    }

    const fixBadgeCount = async () => {
      const notificationList = await FirebaseMessaging.getDeliveredNotifications();
      return Badge.set({ count: notificationList.notifications.length });
    };

    this.platform.pause.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(fixBadgeCount);
    this.platform.resume.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(fixBadgeCount);

    await fixBadgeCount();
  }

  private enableTenantTheme(theme: string): void {
    const body = document.body;
    this.renderer.addClass(body, theme);
  }

  private disableTenantTheme(theme: string): void {
    const body = document.body;
    this.renderer.removeClass(body, theme);
  }

  private initializeDefaultTheme() {
    this.defaultTheme = this.environment.defaultTheme || '';
    this.themeToApply = this.defaultTheme;
  }

  private handleTranslationsChangeForTenant() {
    this.multiTenantService.tenantChange$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        const currentLang = this.translateService.getCurrentLang();
        if (currentLang === null) {
          return;
        }
        this.translateService.getLangs().forEach((lang) => this.translateService.resetLang(lang));
        this.translateService.reloadLang(currentLang).subscribe();
      });
  }
}
