import { Routes } from '@angular/router';
import { Dashboard } from './pages/dashboard/dashboard';
import { Login } from './pages/login/login';

export const routes: Routes = [
  { path: '', component: Dashboard, title: 'Pulso Industrial — Dashboard' },
  { path: 'dashboard', redirectTo: '', pathMatch: 'full' },
  { path: 'conta', component: Login, title: 'Pulso Industrial — Entrar ou Cadastrar' },
  { path: 'login', redirectTo: 'conta', pathMatch: 'full' },
  { path: 'cadastro', redirectTo: 'conta', pathMatch: 'full' },
  { path: 'produtos', redirectTo: 'equipamentos', pathMatch: 'full' },
  {
    path: 'equipamentos',
    component: Dashboard,
    data: { tab: 'equipamentos' },
    title: 'Pulso Industrial — Equipamentos',
  },
  {
    path: 'monitoramento',
    component: Dashboard,
    data: { tab: 'monitoramento' },
    title: 'Pulso Industrial — Monitoramento',
  },
  {
    path: 'analises',
    component: Dashboard,
    data: { tab: 'analises' },
    title: 'Pulso Industrial — Análises',
  },
  {
    path: 'alertas',
    component: Dashboard,
    data: { tab: 'alertas' },
    title: 'Pulso Industrial — Alertas',
  },
  {
    path: 'manutencao',
    component: Dashboard,
    data: { tab: 'manutencao' },
    title: 'Pulso Industrial — Manutenção',
  },
  {
    path: 'relatorios',
    component: Dashboard,
    data: { tab: 'relatorios' },
    title: 'Pulso Industrial — Relatórios',
  },
  {
    path: 'integracoes',
    component: Dashboard,
    data: { tab: 'integracoes' },
    title: 'Pulso Industrial — Integrações',
  },
  {
    path: 'configuracoes',
    component: Dashboard,
    data: { tab: 'configuracoes' },
    title: 'Pulso Industrial — Configurações',
  },
  { path: '**', redirectTo: '' },
];
