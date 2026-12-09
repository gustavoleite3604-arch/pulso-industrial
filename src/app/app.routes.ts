import { Routes } from '@angular/router';
import { Dashboard } from './pages/dashboard/dashboard';
import { Login } from './pages/login/login';
import { Cadastro } from './pages/cadastro/cadastro';
import { Produtos } from './pages/produtos/produtos';

export const routes: Routes = [
  { path: '', component: Dashboard, title: 'Pulso Industrial — Dashboard' },
  { path: 'dashboard', redirectTo: '', pathMatch: 'full' },
  { path: 'login', component: Login, title: 'Pulso Industrial — Login' },
  { path: 'cadastro', component: Cadastro, title: 'Pulso Industrial — Cadastro' },
  { path: 'produtos', component: Produtos, title: 'Pulso Industrial — Equipamentos' },
  { path: '**', redirectTo: '' },
];
