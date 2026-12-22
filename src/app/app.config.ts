import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { ActivatedRouteSnapshot, BaseRouteReuseStrategy, provideRouter, RouteReuseStrategy } from '@angular/router';

import { routes } from './app.routes';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';

import { Dashboard } from './pages/dashboard/dashboard';

// Retain the same telemetry session when navigating between dashboard routes.
class DashboardReuseStrategy extends BaseRouteReuseStrategy {
  override shouldReuseRoute(next: ActivatedRouteSnapshot, current: ActivatedRouteSnapshot) {
    return (next.component === Dashboard && current.component === Dashboard)
      || super.shouldReuseRoute(next, current);
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    { provide: RouteReuseStrategy, useClass: DashboardReuseStrategy },
    provideClientHydration(withEventReplay())
  ]
};
