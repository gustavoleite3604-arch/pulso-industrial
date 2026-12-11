import { Routes } from '@angular/router';
import { Dashboard } from './pages/dashboard/dashboard';
import { Login } from './pages/login/login';
import { Produtos } from './pages/produtos/produtos';

export const routes: Routes = [
  { path: '', component: Dashboard, title: 'Pulso Industrial — Dashboard' },
  { path: 'dashboard', redirectTo: '', pathMatch: 'full' },
  { path: 'conta', component: Login, title: 'Pulso Industrial — Entrar ou Cadastrar' },
  { path: 'login', redirectTo: 'conta', pathMatch: 'full' },
  { path: 'cadastro', redirectTo: 'conta', pathMatch: 'full' },
  { path: 'produtos', component: Produtos, title: 'Pulso Industrial — Equipamentos' },
  { path: '**', redirectTo: '' },
];
