import { localCollection } from './workspace-data';
import { focusStackedDetail } from './stacked-detail';
import { Component, afterNextRender, DestroyRef, inject, computed, input, linkedSignal, signal } from '@angular/core';
import type { AlertItem, EquipmentAsset, PlantUnitOption } from './dashboard.models';
import { isAlertActive } from './dashboard.models';

export type ReportFormat = 'PDF' | 'XLSX';
export type LibraryTab = 'recent' | 'scheduled' | 'templates';

export interface ReportKpiTile {
  readonly icon: 'thermometer' | 'pulse' | 'check-ring' | 'alert-triangle' | 'wrench';
  readonly tone: 'orange' | 'blue' | 'green';
  readonly label: string;
  readonly value: string;
}

export interface ReportDocumentItem {
  readonly id: string;
  readonly tab: LibraryTab;
  readonly schedule?: {recipient:string; last:number};
  readonly title: string;
  readonly scope: string;
  readonly format: ReportFormat;
  readonly dateLabel: string;
  readonly periodSubtitle: string;
  readonly chartTitle: string;
  readonly chartUnit: string;
  readonly yTicks: readonly number[];
  readonly xLabels: readonly string[];
  readonly series: readonly number[];
  readonly calloutText: string;
  readonly noteText: string;
  readonly kpis: readonly [ReportKpiTile, ReportKpiTile, ReportKpiTile];
  readonly tableRows: readonly { metric: string; baseline: string; current: string; status: string }[];
  readonly recommendations: readonly string[];
}

const PAGE_SIZE = 5;

const WEEKLY_PUMP_SERIES: readonly number[] = [
  73.1, 74.0, 74.6, 77.2, 78.2, 76.9, 75.8, 76.9, 79.6, 81.4, 81.1, 79.0, 78.3, 80.2, 83.2, 82.6,
  84.7, 83.2, 84.4, 86.5, 86.0, 84.3, 85.6, 88.2, 89.2, 88.1, 88.9, 90.2, 91.2,
];

function formatPt(value: number, digits = 1): string {
  return Number.isFinite(value) ? value.toFixed(digits).replace('.', ',') : '—';
}

function buildSmoothSvgPath(pts: readonly { x: number; y: number }[]): string {
  if (!pts.length) return '';
  let d = `M${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const midX = ((prev.x + curr.x) / 2).toFixed(2);
    d += ` C${midX} ${prev.y.toFixed(2)} ${midX} ${curr.y.toFixed(2)} ${curr.x.toFixed(2)} ${curr.y.toFixed(2)}`;
  }
  return d;
}

const INITIAL_REPORTS: readonly ReportDocumentItem[] = [
  {
    id: 'rep-1',
    tab: 'recent',
    title: 'Desempenho semanal',
    scope: 'Motobomba #102',
    format: 'PDF',
    dateLabel: '21 dez 2026',
    periodSubtitle: 'Motobomba #102 · 15 a 21 dez 2026',
    chartTitle: 'Temperatura (°C)',
    chartUnit: '°C',
    yTicks: [95, 90, 85, 80, 75, 70],
    xLabels: ['15 dez', '17 dez', '19 dez', '21 dez'],
    series: WEEKLY_PUMP_SERIES,
    calloutText: '91,2 °C',
    noteText: 'Alerta térmico no mancal · OS-0248',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Temp. média', value: '78,4 °C' },
      { icon: 'pulse', tone: 'blue', label: 'Vibração média', value: '4,2 mm/s' },
      { icon: 'check-ring', tone: 'green', label: 'Disponibilidade', value: '99,3%' },
    ],
    tableRows: [
      { metric: 'Temperatura do mancal', baseline: '72,2 °C', current: '91,2 °C', status: 'Crítico (+6,2 °C)' },
      { metric: 'Vibração global RMS', baseline: '3,4 mm/s', current: '5,1 mm/s', status: 'Atenção' },
      { metric: 'Potência absorvida', baseline: '46,8 kW', current: '48,0 kW', status: 'Nominal' },
      { metric: 'Rendimento hidráulico', baseline: '91,0%', current: '89,4%', status: 'Leve queda' },
    ],
    recommendations: [
      'Executar OS-0248 (Inspeção do mancal e verificação de lubrificante ISO VG 46).',
      'Conferir alinhamento a laser entre eixo da voluta e motor WEG IE4 após resfriamento.',
      'Reavaliar tendência vibratória em 24h no painel de Monitoramento.',
    ],
  },
  {
    id: 'rep-2',
    tab: 'recent',
    title: 'Histórico de alertas',
    scope: 'Planta São Paulo #01',
    format: 'XLSX',
    dateLabel: '20 dez 2026',
    periodSubtitle: 'Planta São Paulo #01 · 14 a 20 dez 2026',
    chartTitle: 'Temperatura média dos alertas (°C)',
    chartUnit: '°C',
    yTicks: [95, 90, 85, 80, 75, 70],
    xLabels: ['14 dez', '16 dez', '18 dez', '20 dez'],
    series: [74.5, 75.8, 77.1, 76.4, 79.2, 81.0, 80.3, 82.6, 84.1, 83.5, 86.4, 88.0],
    calloutText: '88,0 °C',
    noteText: '4 alertas ativos consolidados no período · 1 crítico',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Pico térmico', value: '91,2 °C' },
      { icon: 'pulse', tone: 'blue', label: 'Tempo resposta', value: '14 min' },
      { icon: 'check-ring', tone: 'green', label: 'Taxa resolução', value: '94,8%' },
    ],
    tableRows: [
      { metric: 'Alertas críticos', baseline: '1', current: '1', status: 'Em atendimento' },
      { metric: 'Alertas de atenção', baseline: '2', current: '2', status: 'Monitorados' },
      { metric: 'Informativos de sensores', baseline: '1', current: '1', status: 'OS-0247 aberta' },
    ],
    recommendations: [
      'Priorizar substituição da bateria do sensor da Bomba #03 (18%).',
      'Manter limiar térmico preventivo de 85 °C nas motobombas principais.',
    ],
  },
  {
    id: 'rep-3',
    tab: 'recent',
    title: 'Ordens de serviço',
    scope: 'Manutenção',
    format: 'PDF',
    dateLabel: '19 dez 2026',
    periodSubtitle: 'Manutenção · Consolidado mensal dez 2026',
    chartTitle: 'Cumprimento de SLA (%)',
    chartUnit: '%',
    yTicks: [100, 96, 92, 88, 84, 80],
    xLabels: ['01 dez', '07 dez', '13 dez', '19 dez'],
    series: [89.0, 90.4, 91.2, 90.8, 92.5, 93.8, 93.1, 94.6, 95.2, 96.0, 96.4],
    calloutText: '96,4%',
    noteText: '18 ordens concluídas no mês · 3 pendentes na carteira',
    kpis: [
      { icon: 'wrench', tone: 'orange', label: 'OS concluídas', value: '18' },
      { icon: 'pulse', tone: 'blue', label: 'MTTR médio', value: '2,4 h' },
      { icon: 'check-ring', tone: 'green', label: 'SLA no prazo', value: '96,4%' },
    ],
    tableRows: [
      { metric: 'Preventivas executadas', baseline: '11', current: '13', status: '+18%' },
      { metric: 'Corretivas planejadas', baseline: '6', current: '5', status: 'Redução' },
      { metric: 'Backlog em aberto', baseline: '10 OS', current: '9 OS', status: 'Controlado' },
    ],
    recommendations: [
      'Concluir OS-0248 e OS-0247 previstas para o turno atual.',
      'Confirmar bloqueio LOTO para revisão preventiva do Motor #101 em 24 dez.',
    ],
  },
  {
    id: 'rep-4',
    tab: 'recent',
    title: 'Temperatura e vibração',
    scope: 'Motor #101',
    format: 'XLSX',
    dateLabel: '18 dez 2026',
    periodSubtitle: 'Motor #101 · 12 a 18 dez 2026',
    chartTitle: 'Temperatura (°C)',
    chartUnit: '°C',
    yTicks: [90, 86, 82, 78, 74, 70],
    xLabels: ['12 dez', '14 dez', '16 dez', '18 dez'],
    series: [74.2, 75.0, 74.8, 75.9, 76.4, 76.1, 75.6, 76.8, 77.0, 76.4],
    calloutText: '76,4 °C',
    noteText: 'Revisão preventiva agendada · OS-0244 em 24 dez',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Temp. média', value: '75,8 °C' },
      { icon: 'pulse', tone: 'blue', label: 'Vibração média', value: '4,1 mm/s' },
      { icon: 'check-ring', tone: 'green', label: 'Disponibilidade', value: '99,7%' },
    ],
    tableRows: [
      { metric: 'Temperatura estator', baseline: '75,5 °C', current: '76,4 °C', status: 'Nominal' },
      { metric: 'Vibração LA/LOA', baseline: '4,0 mm/s', current: '4,2 mm/s', status: 'ISO Zona A' },
    ],
    recommendations: ['Ativo operando em faixa ótima; manter revisão programada OS-0244.'],
  },
  {
    id: 'rep-5',
    tab: 'recent',
    title: 'Disponibilidade da planta',
    scope: 'Planta São Paulo #01',
    format: 'PDF',
    dateLabel: '17 dez 2026',
    periodSubtitle: 'Planta São Paulo #01 · 11 a 17 dez 2026',
    chartTitle: 'Disponibilidade operacional (%)',
    chartUnit: '%',
    yTicks: [100, 99, 98, 97, 96, 95],
    xLabels: ['11 dez', '13 dez', '15 dez', '17 dez'],
    series: [98.6, 98.9, 98.8, 99.1, 99.0, 99.2, 99.4, 99.2, 99.3],
    calloutText: '99,3%',
    noteText: '11 de 12 equipamentos em regime nominal contínuo',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Carga total', value: '312 kW' },
      { icon: 'pulse', tone: 'blue', label: 'Eficiência média', value: '95,0%' },
      { icon: 'check-ring', tone: 'green', label: 'Disponibilidade', value: '99,3%' },
    ],
    tableRows: [
      { metric: 'Ativos operacionais', baseline: '11', current: '11', status: '91,7% da frota' },
      { metric: 'MTBF global', baseline: '640 h', current: '684 h', status: '+6,8%' },
    ],
    recommendations: ['Manter balanceamento de carga entre linhas de bombeamento e utilidades.'],
  },
  {
    id: 'rep-6',
    tab: 'recent',
    title: 'Eficiência hidráulica',
    scope: 'Bomba #03',
    format: 'PDF',
    dateLabel: '16 dez 2026',
    periodSubtitle: 'Bomba #03 · 10 a 16 dez 2026',
    chartTitle: 'Temperatura (°C)',
    chartUnit: '°C',
    yTicks: [90, 86, 82, 78, 74, 70],
    xLabels: ['10 dez', '12 dez', '14 dez', '16 dez'],
    series: [75.8, 76.4, 77.0, 76.8, 77.6, 78.1, 77.9, 78.4, 78.6],
    calloutText: '78,6 °C',
    noteText: 'Rendimento multiestágio estável em 94,1%',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Temp. média', value: '77,4 °C' },
      { icon: 'pulse', tone: 'blue', label: 'Vibração média', value: '4,8 mm/s' },
      { icon: 'check-ring', tone: 'green', label: 'Disponibilidade', value: '99,1%' },
    ],
    tableRows: [
      { metric: 'Pressão de recalque', baseline: '15,4 bar', current: '15,7 bar', status: 'Nominal' },
    ],
    recommendations: ['Concluir troca da bateria do sensor sem fio (OS-0247).'],
  },
  {
    id: 'rep-7',
    tab: 'recent',
    title: 'Consumo energético',
    scope: 'Turbina #04',
    format: 'XLSX',
    dateLabel: '15 dez 2026',
    periodSubtitle: 'Turbina #04 · 09 a 15 dez 2026',
    chartTitle: 'Temperatura (°C)',
    chartUnit: '°C',
    yTicks: [92, 88, 84, 80, 76, 72],
    xLabels: ['09 dez', '11 dez', '13 dez', '15 dez'],
    series: [79.5, 80.1, 80.8, 81.2, 80.9, 81.5, 82.0, 82.1],
    calloutText: '82,1 °C',
    noteText: 'Cogeração operando dentro da curva isentrópica nominal',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Temp. média', value: '81,0 °C' },
      { icon: 'pulse', tone: 'blue', label: 'Vibração média', value: '4,5 mm/s' },
      { icon: 'check-ring', tone: 'green', label: 'Disponibilidade', value: '99,8%' },
    ],
    tableRows: [{ metric: 'Potência gerada', baseline: '50,2 kW', current: '51,0 kW', status: 'Ótimo' }],
    recommendations: ['Executar análise termográfica programada (OS-0243).'],
  },
  {
    id: 'rep-8',
    tab: 'recent',
    title: 'Inspeção preditiva mensal',
    scope: 'Compressor #01',
    format: 'PDF',
    dateLabel: '14 dez 2026',
    periodSubtitle: 'Compressor #01 · 08 a 14 dez 2026',
    chartTitle: 'Temperatura (°C)',
    chartUnit: '°C',
    yTicks: [90, 86, 82, 78, 74, 70],
    xLabels: ['08 dez', '10 dez', '12 dez', '14 dez'],
    series: [77.2, 78.0, 78.5, 79.1, 78.8, 79.6, 80.2],
    calloutText: '80,2 °C',
    noteText: 'Diferencial do elemento coalescente dentro do limite',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Temp. média', value: '78,9 °C' },
      { icon: 'pulse', tone: 'blue', label: 'Vibração média', value: '4,6 mm/s' },
      { icon: 'check-ring', tone: 'green', label: 'Disponibilidade', value: '99,5%' },
    ],
    tableRows: [{ metric: 'Pressão de linha', baseline: '8,1 bar', current: '8,2 bar', status: 'Estável' }],
    recommendations: ['Programar troca preventiva do elemento separador em 28 dez (OS-0241).'],
  },
  {
    id: 'rep-9',
    tab: 'recent',
    title: 'Curvas térmicas de refrigeração',
    scope: 'Bomba #08',
    format: 'XLSX',
    dateLabel: '13 dez 2026',
    periodSubtitle: 'Bomba #08 · 07 a 13 dez 2026',
    chartTitle: 'Temperatura (°C)',
    chartUnit: '°C',
    yTicks: [85, 82, 79, 76, 73, 70],
    xLabels: ['07 dez', '09 dez', '11 dez', '13 dez'],
    series: [72.0, 72.5, 73.1, 72.8, 73.4, 73.9, 74.1],
    calloutText: '74,1 °C',
    noteText: 'Circuito da torre norte estabilizado após limpeza',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Temp. média', value: '73,1 °C' },
      { icon: 'pulse', tone: 'blue', label: 'Vibração média', value: '4,2 mm/s' },
      { icon: 'check-ring', tone: 'green', label: 'Disponibilidade', value: '99,5%' },
    ],
    tableRows: [{ metric: 'Vazão recirculação', baseline: '268 m³/h', current: '273 m³/h', status: 'Nominal' }],
    recommendations: ['Manter inspeção de selo mecânico programada (OS-0242).'],
  },
  {
    id: 'rep-10',
    tab: 'recent',
    title: 'Conformidade ISO 10816',
    scope: 'Planta São Paulo #01',
    format: 'PDF',
    dateLabel: '12 dez 2026',
    periodSubtitle: 'Planta São Paulo #01 · Auditoria vibratória',
    chartTitle: 'Temperatura média (°C)',
    chartUnit: '°C',
    yTicks: [88, 84, 80, 76, 72, 68],
    xLabels: ['06 dez', '08 dez', '10 dez', '12 dez'],
    series: [75.0, 75.8, 76.2, 76.9, 77.1, 77.5, 78.0],
    calloutText: '78,0 °C',
    noteText: '91,7% dos ativos classificados nas Zonas A/B da ISO 10816',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Temp. global', value: '77,1 °C' },
      { icon: 'pulse', tone: 'blue', label: 'Vibração global', value: '4,5 mm/s' },
      { icon: 'check-ring', tone: 'green', label: 'Conformidade', value: '91,7%' },
    ],
    tableRows: [{ metric: 'Zona C/D (Restrição)', baseline: '1 ativo', current: '1 ativo', status: 'Motobomba #102' }],
    recommendations: ['Acompanhar intervenção mecânica na Motobomba #102.'],
  },
  {
    id: 'rep-11',
    tab: 'recent',
    title: 'Auditoria de transporte',
    scope: 'Esteira #02',
    format: 'XLSX',
    dateLabel: '11 dez 2026',
    periodSubtitle: 'Esteira #02 · 05 a 11 dez 2026',
    chartTitle: 'Temperatura (°C)',
    chartUnit: '°C',
    yTicks: [82, 79, 76, 73, 70, 67],
    xLabels: ['05 dez', '07 dez', '09 dez', '11 dez'],
    series: [69.8, 70.2, 70.9, 71.1, 71.4, 71.6, 71.8],
    calloutText: '71,8 °C',
    noteText: 'Alinhamento óptico da cinta confirmado sem desvios',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Temp. média', value: '71,0 °C' },
      { icon: 'pulse', tone: 'blue', label: 'Vibração média', value: '3,9 mm/s' },
      { icon: 'check-ring', tone: 'green', label: 'Disponibilidade', value: '99,6%' },
    ],
    tableRows: [{ metric: 'Velocidade linear', baseline: '1,15 m/s', current: '1,15 m/s', status: 'Nominal' }],
    recommendations: ['Operação normal na linha de expedição.'],
  },
  {
    id: 'rep-12',
    tab: 'recent',
    title: 'Balanço operacional mensal',
    scope: 'Planta São Paulo #01',
    format: 'PDF',
    dateLabel: '10 dez 2026',
    periodSubtitle: 'Planta São Paulo #01 · Consolidado executivo',
    chartTitle: 'Disponibilidade (%)',
    chartUnit: '%',
    yTicks: [100, 99, 98, 97, 96, 95],
    xLabels: ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4'],
    series: [98.8, 99.0, 99.1, 99.2, 99.1, 99.3],
    calloutText: '99,3%',
    noteText: 'Meta corporativa de 98,5% superada pelo 4º mês consecutivo',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Temp. média', value: '77,8 °C' },
      { icon: 'pulse', tone: 'blue', label: 'Vibração média', value: '4,4 mm/s' },
      { icon: 'check-ring', tone: 'green', label: 'Disponibilidade', value: '99,3%' },
    ],
    tableRows: [{ metric: 'OEE Global', baseline: '91,2%', current: '93,4%', status: '+2,2 p.p.' }],
    recommendations: ['Manter rotina semanal de revisão preditiva integrada.'],
  },
  // Scheduled Dispatches ('scheduled' tab)
  {
    id: 'sched-1',
    tab: 'scheduled',
    title: 'Resumo executivo semanal',
    scope: 'Toda segunda · 07:00',
    format: 'PDF',
    dateLabel: 'Ativo',
    periodSubtitle: 'Envio automático · Diretoria & Engenharia',
    chartTitle: 'Disponibilidade (%)',
    chartUnit: '%',
    yTicks: [100, 99, 98, 97, 96, 95],
    xLabels: ['Seg', 'Qua', 'Sex', 'Dom'],
    series: [98.9, 99.1, 99.0, 99.2, 99.3],
    calloutText: '99,3%',
    noteText: 'Destinatários: engenharia@pulsoindustrial.com.br',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Frequência', value: 'Semanal' },
      { icon: 'pulse', tone: 'blue', label: 'Ativos', value: '12' },
      { icon: 'check-ring', tone: 'green', label: 'Disponibilidade', value: '99,3%' },
    ],
    tableRows: [{ metric: 'Próximo disparo', baseline: '07:00 BRT', current: 'Segunda-feira', status: 'Programado' }],
    recommendations: ['Envio automático ativo com anexo PDF assinado.'],
  },
  {
    id: 'sched-2',
    tab: 'scheduled',
    title: 'Planilha diária de telemetria',
    scope: 'Diário · 06:00',
    format: 'XLSX',
    dateLabel: 'Ativo',
    periodSubtitle: 'Envio automático · Supervisão de Turno',
    chartTitle: 'Temperatura (°C)',
    chartUnit: '°C',
    yTicks: [95, 90, 85, 80, 75, 70],
    xLabels: ['00h', '08h', '16h', '24h'],
    series: [75.2, 76.4, 77.9, 78.4, 79.1],
    calloutText: '79,1 °C',
    noteText: 'Destinatários: supervisao@pulsoindustrial.com.br',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Frequência', value: 'Diária' },
      { icon: 'pulse', tone: 'blue', label: 'Amostras/dia', value: '1.440' },
      { icon: 'check-ring', tone: 'green', label: 'Status', value: 'Ativo' },
    ],
    tableRows: [{ metric: 'Formato exportado', baseline: 'CSV/XLSX', current: 'UTF-8', status: 'Ativo' }],
    recommendations: ['Integração automática com BI de confiabilidade.'],
  },
  // Templates ('templates' tab)
  {
    id: 'tpl-1',
    tab: 'templates',
    title: 'Modelo preditivo ISO 10816',
    scope: 'Padrão Confiabilidade',
    format: 'PDF',
    dateLabel: 'Modelo',
    periodSubtitle: 'Template técnico · Análise termovibratória',
    chartTitle: 'Temperatura (°C)',
    chartUnit: '°C',
    yTicks: [95, 90, 85, 80, 75, 70],
    xLabels: ['Dia 1', 'Dia 3', 'Dia 5', 'Dia 7'],
    series: WEEKLY_PUMP_SERIES,
    calloutText: '91,2 °C',
    noteText: 'Inclui curvas térmicas, RMS e checklist de ordens de serviço',
    kpis: [
      { icon: 'thermometer', tone: 'orange', label: 'Seções', value: '3 págs.' },
      { icon: 'pulse', tone: 'blue', label: 'Norma', value: 'ISO 10816' },
      { icon: 'check-ring', tone: 'green', label: 'Pronto', value: '100%' },
    ],
    tableRows: [{ metric: 'Escopo compatível', baseline: 'Bombas & Motores', current: 'Toda a frota', status: 'Padrão' }],
    recommendations: ['Clique em Novo relatório para gerar uma edição a partir deste modelo.'],
  },
];

@Component({
  selector: 'app-reports',
  imports: [],
  templateUrl: './reports.html',
  styleUrl: './reports.css',
})
export class Reports {
  readonly canExport = input(true);
  readonly fleet = input.required<readonly EquipmentAsset[]>();
  readonly unit = input.required<PlantUnitOption>();
  readonly alerts = input.required<readonly AlertItem[]>();
  readonly demo = input.required<boolean>();

  protected readonly saved = localCollection<ReportDocumentItem>(() => 'pulso-industrial.reports.v1.' + this.unit().id + (this.demo() ? '.demo' : '.integrated'));
  private readonly reportsStore = computed(() => [...this.saved.items(), ...(this.demo() ? INITIAL_REPORTS : [])]);
  private readonly destroy = inject(DestroyRef);
  constructor() {
    afterNextRender(() => {
      this.runDueSchedules();
      const timer = window.setInterval(() => this.runDueSchedules(), 60000);
      this.destroy.onDestroy(() => clearInterval(timer));
    });
  }

  protected readonly activeTab = signal<LibraryTab>('recent');
  protected readonly searchQuery = signal<string>('');
  protected readonly formatFilter = signal<ReportFormat | 'all'>('all');
  protected readonly showFilters = signal<boolean>(false);
  protected readonly page = signal<number>(1);
  protected readonly previewPage = signal<1 | 2 | 3>(1);

  protected readonly filteredReports = computed<readonly ReportDocumentItem[]>(() => {
    const tab = this.activeTab();
    const q = this.searchQuery().trim().toLowerCase();
    const fmt = this.formatFilter();

    return this.reportsStore().filter((item) => {
      if (item.tab !== tab) return false;
      if (fmt !== 'all' && item.format !== fmt) return false;
      if (q) {
        const hay = `${item.title} ${item.scope} ${item.format} ${item.dateLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  protected readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredReports().length / PAGE_SIZE)),
  );

  protected readonly pageNumbers = computed<readonly number[]>(() =>
    Array.from({ length: this.totalPages() }, (_, i) => i + 1),
  );

  protected readonly currentPage = computed(() => Math.min(this.page(), this.totalPages()));

  protected readonly pagedReports = computed<readonly ReportDocumentItem[]>(() => {
    const start = (this.currentPage() - 1) * PAGE_SIZE;
    return this.filteredReports().slice(start, start + PAGE_SIZE);
  });

  protected readonly rangeSummary = computed<string>(() => {
    const total = this.filteredReports().length;
    if (!total) return '0 de 0';
    const start = (this.currentPage() - 1) * PAGE_SIZE + 1;
    const end = Math.min(total, start + PAGE_SIZE - 1);
    return `${start}–${end} de ${total}`;
  });

  protected readonly selectedId = linkedSignal<readonly ReportDocumentItem[], string | null>({
    source: () => this.pagedReports(),
    computation: (list, prev) => {
      if (prev?.value && list.some((r) => r.id === prev.value)) {
        return prev.value;
      }
      return list[0]?.id ?? null;
    },
  });

  protected readonly selectedReport = computed<ReportDocumentItem | null>(() => {
    const id = this.selectedId();
    const list = this.filteredReports();
    return list.find((r) => r.id === id) ?? list[0] ?? null;
  });

  protected readonly previewChart = computed(() => {
    const rep = this.selectedReport();
    if (!rep || !rep.series.length) return null;

    const yMax = rep.yTicks[0];
    const yMin = rep.yTicks[rep.yTicks.length - 1];
    const span = Math.max(1, yMax - yMin);
    const toY = (v: number) => Math.max(0, Math.min(100, ((yMax - v) / span) * 100));

    const pts = rep.series.map((v, idx) => ({
      x: (idx * 100) / Math.max(1, rep.series.length - 1),
      y: toY(v),
    }));
    const linePath = buildSmoothSvgPath(pts);
    const last = pts[pts.length - 1];
    const areaPath = `${linePath} L100 100 L0 100 Z`;
    const ticks = rep.yTicks.map((v) => ({
      label: String(v),
      topPct: toY(v),
    }));

    return {
      ticks,
      xLabels: rep.xLabels,
      linePath,
      areaPath,
      endX: last.x,
      endY: last.y,
      calloutText: rep.calloutText,
    };
  });

  protected selectTab(tab: LibraryTab): void {
    this.activeTab.set(tab);
    this.page.set(1);
    this.previewPage.set(1);
  }

  protected selectReport(item: ReportDocumentItem, panel: HTMLElement): void {
    this.selectedId.set(item.id);
    this.previewPage.set(1);
    focusStackedDetail(panel);
  }

  protected goToPage(p: number): void {
    this.page.set(Math.max(1, Math.min(this.totalPages(), p)));
    this.previewPage.set(1);
  }

  protected stepPreviewPage(delta: -1 | 1): void {
    const next = Math.max(1, Math.min(3, this.previewPage() + delta)) as 1 | 2 | 3;
    this.previewPage.set(next);
  }

  protected readonly message = signal('');
  protected readonly exporting = signal(false);
  private snapshot(title: string, format: ReportFormat, scopeId: string): ReportDocumentItem {
    const assets = this.fleet().filter(a => scopeId === 'plant' || a.id === scopeId);
    const live = assets.filter(a => Number.isFinite(a.temperature) && Number.isFinite(a.vibration));
    const scope = scopeId === 'plant' ? this.unit().cityState : assets[0]?.code ?? scopeId;
    const dateLabel = new Date().toLocaleString('pt-BR');
    const mean = (key: 'temperature' | 'vibration', suffix: string) =>
      live.length ? formatPt(live.reduce((sum, a) => sum + a[key], 0) / live.length) + suffix : '—';
    const active = this.alerts().filter(al => isAlertActive(al) && assets.some(a => a.id === al.equipmentId));
    const origin = this.demo() ? 'Demonstração' : 'Telemetria integrada';
    const series = live.length > 1 ? live.map(a => a.temperature) : [];
    const min = Math.floor(Math.min(0, ...series) / 5) * 5;
    const step = Math.max(1, Math.ceil((Math.max(0, ...series) - min) / 5));
    return {
      id: crypto.randomUUID(), tab: 'recent', title, scope, format, dateLabel,
      periodSubtitle: [scope, origin, dateLabel].join(' · '),
      chartTitle: 'Temperatura por equipamento (°C) · ordem da tabela', chartUnit: '°C',
      yTicks: Array.from({length: 6}, (_, i) => min + (5 - i) * step),
      xLabels: ['1', String(live.length)], series,
      calloutText: series.length ? formatPt(series.at(-1)!) + ' °C' : '',
      noteText: live.length ? live.length + ' de ' + assets.length + ' com leitura disponível' : 'Sem leituras disponíveis',
      kpis: [
        {icon:'thermometer', tone:'orange', label:'Temp. média', value:mean('temperature',' °C')},
        {icon:'pulse', tone:'blue', label:'Vibração média', value:mean('vibration',' mm/s')},
        {icon:'alert-triangle', tone:'orange', label:'Alertas ativos', value:String(active.length)},
      ],
      tableRows: [...live, ...assets.filter(a => !live.includes(a))].flatMap(a =>
        (['temperature', 'vibration'] as const).map(key => {
          const temp = key === 'temperature';
          const suffix = temp ? ' °C' : ' mm/s';
          const limit = temp ? a.tempLimit : a.vibLimit;
          return {metric: a.code + (temp ? ' · Temperatura' : ' · Vibração'),
            baseline: formatPt(limit) + suffix,
            current: Number.isFinite(a[key]) ? formatPt(a[key]) + suffix : '—',
            status: a.health === 'offline' ? 'Sem sinal' : a[key] > limit ? 'Acima do limite' : 'Normal'};
        })),
      recommendations: active.length ? active.map(al => al.equipment + ' · ' + al.message)
        : ['Nenhum alerta ativo no escopo selecionado.'],
    };
  }

  private add(report: ReportDocumentItem) {
    this.saved.save([report, ...this.saved.items()]);
    this.searchQuery.set('');
    this.formatFilter.set('all');
    this.selectTab(report.tab);
    this.selectedId.set(report.id);
    this.message.set(report.tab === 'scheduled' ? 'Programação local salva. O envio por e-mail é manual.' : 'Relatório gerado.');
  }

  protected createReport(event: SubmitEvent, form: HTMLFormElement, dialog: HTMLDialogElement): void {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    this.add(this.snapshot(String(data.get('title')).trim(), data.get('format') === 'XLSX' ? 'XLSX' : 'PDF', String(data.get('scope'))));
    dialog.close();
  }

  protected scheduleDispatch(event: SubmitEvent, form: HTMLFormElement, dialog: HTMLDialogElement): void {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const frequency = String(data.get('frequency'));
    const recipient = String(data.get('recipient')).trim();
    const report = this.snapshot(String(data.get('title')).trim(), data.get('format') === 'XLSX' ? 'XLSX' : 'PDF', 'plant');
    this.add({...report, tab:'scheduled', scope:frequency, dateLabel:'Local',
      schedule: {recipient, last:Date.now()},
      noteText:'Preparação local · ' + frequency + ' · ' + recipient,
    });
    dialog.close();
  }

  protected removeSchedule(report: ReportDocumentItem) {
    this.saved.save(this.saved.items().filter(r => r.id !== report.id));
    this.message.set('Agendamento cancelado.');
  }

  // Catch up once per schedule when the library opens after a due date.
  private runDueSchedules() {
    const now = new Date();
    const generated: ReportDocumentItem[] = [];
    const items = this.saved.items().map(item => {
      if (!item.schedule) return item;
      const due = new Date(now);
      if (item.scope.startsWith('Diário')) {
        due.setHours(6,0,0,0);
        if (due > now) due.setDate(due.getDate()-1);
      } else if (item.scope.startsWith('Toda')) {
        due.setHours(7,0,0,0);
        due.setDate(due.getDate() - (due.getDay()+6)%7);
        if (due > now) due.setDate(due.getDate()-7);
      } else {
        due.setDate(1);
        due.setHours(8,0,0,0);
        if (due > now) due.setMonth(due.getMonth()-1);
      }
      if (due.getTime() <= item.schedule.last) return item;
      const report = this.snapshot(item.title,item.format,'plant');
      generated.push({...report, recommendations: [...report.recommendations, 'Envio manual para ' + item.schedule.recipient]});
      return {...item, schedule: {...item.schedule, last: now.getTime()}};
    });
    if (generated.length) {
      this.saved.save([...generated, ...items]);
      this.message.set('Relatórios programados disponíveis em Recentes para envio manual.');
    }
  }

  protected async downloadReport(report: ReportDocumentItem): Promise<void> {
    if (!this.canExport()) { this.message.set('Entre na sua conta para exportar.'); return; }
    if (this.exporting()) return;
    this.exporting.set(true);
    this.message.set('Preparando arquivo…');
    try {
      const {reportFile} = await import('./report-export');
      const blob = await reportFile(report);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'pulso-industrial-' + report.title.toLowerCase().normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g,'-') + '.' + report.format.toLowerCase();
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      this.message.set('Arquivo ' + report.format + ' gerado.');
    } catch {
      this.message.set('Não foi possível gerar o arquivo. Tente novamente.');
    } finally { this.exporting.set(false); }
  }
}
