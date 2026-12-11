import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('opens the same account page from the dashboard and from both legacy paths', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    await fixture.whenStable();

    const dashboard = fixture.nativeElement as HTMLElement;
    dashboard.querySelector<HTMLAnchorElement>('a.account-link')!.click();
    await fixture.whenStable();
    expect(router.url).toBe('/conta');
    expect(dashboard.querySelector('h1')?.textContent).toBe('Bem-vindo de volta');

    for (const path of ['/login', '/cadastro']) {
      await router.navigateByUrl(path);
      await fixture.whenStable();
      expect(router.url).toBe('/conta');
      expect(dashboard.querySelector('h1')?.textContent).toBe('Bem-vindo de volta');
    }
  });
});

