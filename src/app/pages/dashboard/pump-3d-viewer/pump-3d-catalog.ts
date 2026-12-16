const formatSensorReading = (value: number, digits: number) =>
  Number.isFinite(value) ? value.toFixed(digits) : '—';

import {
  Asset3dHudMetric,
  PumpHotspotConfig,
  PumpLiveTelemetryInput,
  PumpTechnicalSpecGroup,
} from './pump-3d-viewer.models';

export interface Asset3dCatalogEntry {
  readonly ariaLabel: string;
  readonly cameraPos: readonly [number, number, number];
  readonly cameraTarget: readonly [number, number, number];
  readonly hudMetrics: readonly Asset3dHudMetric[];
  readonly hotspots: readonly PumpHotspotConfig[];
  readonly datasheet: readonly PumpTechnicalSpecGroup[];
}

export function getAsset3dCatalogEntry(
  assetId: string,
  assetCode: string,
  assetName: string,
  data: PumpLiveTelemetryInput,
  tempLimit = 85,
): Asset3dCatalogEntry {
  const sealStatus: 'normal' | 'warning' | 'critical' = data.isAnomaly
    ? 'critical'
    : data.vibrationMms > 5.1
      ? 'warning'
      : 'normal';
  const motorStatus: 'normal' | 'warning' | 'critical' = data.isAnomaly ? 'warning' : 'normal';

  switch (assetId) {
    // 1. BOMBA #03 — Bomba Centrífuga Hidráulica Multiestágio de Alta Pressão
    case 'eq-003': {
      const flow = (data.flowRateM3h * 0.62).toFixed(1);
      const press = (data.headPressureBar * 2.45).toFixed(2);
      const rpm = Math.round(data.rpm * 1.02);
      return {
        ariaLabel: `Modelo 3D interativo da ${assetCode} — ${assetName}`,
        cameraPos: [2.45, 1.52, 3.35],
        cameraTarget: [-0.05, -0.04, 0],
        hudMetrics: [
          { value: flow, unit: 'm³/h' },
          { value: press, unit: 'bar' },
          { value: String(rpm), unit: 'RPM' },
        ],
        hotspots: [
          {
            id: 'suction_volute',
            badgeNumber: '1',
            title: 'Coletor Sucção',
            subtitle: 'Câmara Flanged PN40 DN80',
            material: 'Aço Fundido ASTM A216 WCB',
            status: 'normal',
            basePosition: [-1.42, 0.56, 0.24],
            explodedOffsetX: -0.92,
            cameraTargetOffset: [-1.25, 0.08, 0],
            specs: [
              { label: 'Vazão', value: `${flow} m³/h` },
              { label: 'Pressão Rec.', value: `${press} bar` },
              { label: 'Bocais', value: 'DN80 / DN65' },
              { label: 'Classe', value: 'PN40 (40 bar)' },
            ],
          },
          {
            id: 'impeller',
            badgeNumber: '2',
            title: 'Estágios (4x)',
            subtitle: 'Difusores & Rotores Fechados',
            material: 'Inox Duplex SAF 2205',
            status: 'normal',
            basePosition: [-0.82, -0.1, 0.44],
            explodedOffsetX: -0.35,
            cameraTargetOffset: [-0.82, -0.02, 0],
            specs: [
              { label: 'Estágios', value: '4x Ø 195 mm' },
              { label: 'Rotação', value: `${rpm} RPM` },
              { label: 'Rendimento', value: `${data.efficiencyPct.toFixed(1)}%` },
              { label: 'NPSHr', value: '2.6 mca' },
            ],
          },
          {
            id: 'seal_bearing',
            badgeNumber: '3',
            title: 'Selo/Mancal',
            subtitle: 'Cartucho Balanceado Alta Pressão',
            material: 'Tungstênio WC / Viton',
            status: sealStatus,
            basePosition: [-0.08, 0.42, 0.32],
            explodedOffsetX: 0.22,
            cameraTargetOffset: [-0.1, 0.04, 0],
            specs: [
              {
                label: 'Temperatura',
                value: `${formatSensorReading(data.temperatureC, 1)} °C`,
                isAlert: data.isAnomaly,
              },
              {
                label: 'Vibração RMS',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 5.1,
              },
              { label: 'Rolamentos', value: 'SKF 6310 / 7310' },
              { label: 'Fluido', value: 'Óleo Hidr. ISO 46' },
            ],
          },
          {
            id: 'motor_drive',
            badgeNumber: '4',
            title: 'Motor IE3',
            subtitle: 'Trifásico 40 cv Alta Pressão',
            material: 'Carcaça 200L Ferro Fundido',
            status: motorStatus,
            basePosition: [1.15, 0.65, 0.24],
            explodedOffsetX: 0.85,
            cameraTargetOffset: [1.05, 0.06, 0],
            specs: [
              { label: 'Potência', value: `${data.powerKw.toFixed(1)} kW (40 cv)` },
              { label: 'Corrente', value: `${data.currentAmp.toFixed(1)} A` },
              { label: 'Tensão/Freq.', value: '440V • 60Hz' },
              { label: 'Grau Prot.', value: 'IP65 • Isol. F' },
            ],
          },
        ],
        datasheet: [
          {
            id: 'spec-hyd',
            category: 'Hidráulica Multiestágio',
            items: [
              { label: 'Modelo / Série', value: 'KSB Multitec MTC 65/4-195' },
              { label: 'Vazão Hidráulica', value: `${flow} m³/h (4 estágios em série)` },
              { label: 'Pressão de Linha', value: `${press} bar (PN40 Alta Pressão)` },
              { label: 'Bocais Flanged', value: 'Sucção DN80 • Recalque Vertical DN65' },
            ],
          },
          {
            id: 'spec-mech',
            category: 'Conjunto Rotativo & Vedação',
            items: [
              { label: 'Câmaras & Tirantes', value: 'Aço WCB + Tirantes Inox AISI 4140' },
              { label: 'Rotores Multiestágio', value: '4x Ø 195 mm • Inox Duplex 2205' },
              { label: 'Selo Mecânico', value: 'Cartucho Balanceado WC / SiC' },
              {
                label: 'Temp. Mancal',
                value: `${formatSensorReading(data.temperatureC, 1)} °C (Máx. ${tempLimit.toFixed(0)} °C)`,
                isAlert: data.isAnomaly,
              },
            ],
          },
          {
            id: 'spec-elec',
            category: 'Acionamento & Vibração',
            items: [
              { label: 'Motor Acoplado', value: 'WEG W22 IE3 • Carcaça 200L • IP65' },
              { label: 'Potência / Rotação', value: `${data.powerKw.toFixed(1)} kW • ${rpm} RPM` },
              {
                label: 'Corrente / Eficiência',
                value: `${data.currentAmp.toFixed(1)} A • ${data.efficiencyPct.toFixed(1)}%`,
              },
              {
                label: 'Vibração Global',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 5.1,
              },
            ],
          },
        ],
      };
    }

    // 2. BOMBA #08 — Bomba Vertical In-Line de Torre de Resfriamento
    case 'eq-008': {
      const flow = (data.flowRateM3h * 1.48).toFixed(1);
      const press = (data.headPressureBar * 0.58).toFixed(2);
      const rpm = Math.round(1765 + (data.powerKw - 19) * 6);
      return {
        ariaLabel: `Modelo 3D interativo da ${assetCode} — ${assetName}`,
        cameraPos: [2.55, 1.48, 3.45],
        cameraTarget: [0, 0.08, 0],
        hudMetrics: [
          { value: flow, unit: 'm³/h' },
          { value: press, unit: 'bar' },
          { value: String(rpm), unit: 'RPM' },
        ],
        hotspots: [
          {
            id: 'suction_volute',
            badgeNumber: '1',
            title: 'Voluta In-Line',
            subtitle: 'Carcaça Duplo Flange DN150',
            material: 'Ferro Fundido ASTM A48 CL-35',
            status: 'normal',
            basePosition: [-0.62, -0.52, 0.42],
            explodedOffsetX: 0,
            explodedOffset: [0, -0.45, 0],
            cameraTargetOffset: [0, -0.52, 0],
            specs: [
              { label: 'Vazão Água', value: `${flow} m³/h` },
              { label: 'Altura Man.', value: `${press} bar` },
              { label: 'Flanges In-Line', value: 'DN150 / DN150' },
              { label: 'Circuito', value: 'Torre Resfriam.' },
            ],
          },
          {
            id: 'impeller',
            badgeNumber: '2',
            title: 'Rotor Vertical',
            subtitle: 'Impelidor Radial Eixo Vertical',
            material: 'Inox Austenítico CF8M (316)',
            status: 'normal',
            basePosition: [0.52, -0.58, 0.48],
            explodedOffsetX: 0,
            explodedOffset: [0, -0.1, 0],
            cameraTargetOffset: [0, -0.45, 0],
            specs: [
              { label: 'Diâmetro', value: 'Ø 285 mm' },
              { label: 'Rotação 4P', value: `${rpm} RPM` },
              { label: 'Rendimento', value: `${data.efficiencyPct.toFixed(1)}%` },
              { label: 'Temp. Água', value: '28.5 °C (Retorno)' },
            ],
          },
          {
            id: 'seal_bearing',
            badgeNumber: '3',
            title: 'Lanterna/Selo',
            subtitle: 'Suporte Vertical & Luva Bipartida',
            material: 'GGG-40 + Selo EPDM / SiC',
            status: sealStatus,
            basePosition: [-0.38, 0.05, 0.34],
            explodedOffsetX: 0,
            explodedOffset: [0, 0.32, 0],
            cameraTargetOffset: [0, 0.05, 0],
            specs: [
              {
                label: 'Temperatura',
                value: `${formatSensorReading(data.temperatureC, 1)} °C`,
                isAlert: data.isAnomaly,
              },
              {
                label: 'Vibração RMS',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 5.0,
              },
              { label: 'Acoplamento', value: 'Rígido Bipartido' },
              { label: 'Vedação', value: 'Selo Cartucho SiC' },
            ],
          },
          {
            id: 'motor_drive',
            badgeNumber: '4',
            title: 'Motor Vertical',
            subtitle: 'Flange B5 4 Polos 25 cv',
            material: 'Carcaça 180M Alumínio/FC-200',
            status: motorStatus,
            basePosition: [0.42, 0.78, 0.32],
            explodedOffsetX: 0,
            explodedOffset: [0, 0.78, 0],
            cameraTargetOffset: [0, 0.68, 0],
            specs: [
              { label: 'Potência', value: `${data.powerKw.toFixed(1)} kW (25 cv)` },
              { label: 'Corrente', value: `${data.currentAmp.toFixed(1)} A` },
              { label: 'Montagem', value: 'Vertical V1 / B5' },
              { label: 'Grau Prot.', value: 'IP66 Chapéu Chuva' },
            ],
          },
        ],
        datasheet: [
          {
            id: 'spec-hyd',
            category: 'Hidráulica de Refrigeração In-Line',
            items: [
              { label: 'Modelo / Série', value: 'Grundfos TP 150-360/4 In-Line' },
              { label: 'Vazão de Recirculação', value: `${flow} m³/h (Torre Célula Norte)` },
              { label: 'Pressão Diferencial', value: `${press} bar • PN16` },
              { label: 'Conexões em Linha', value: 'DN150 x DN150 Opostos Horizontais' },
            ],
          },
          {
            id: 'spec-mech',
            category: 'Conjunto Vertical & Materiais',
            items: [
              { label: 'Voluta In-Line', value: 'Ferro Fundido Epóxi Anticorrosivo' },
              { label: 'Rotor Vertical', value: 'Fechado Ø 285 mm • Inox CF8M' },
              { label: 'Selo Mecânico', value: 'Borracha EPDM / SiC (Água Tratada)' },
              {
                label: 'Temp. Lanterna',
                value: `${formatSensorReading(data.temperatureC, 1)} °C (Máx. ${tempLimit.toFixed(0)} °C)`,
                isAlert: data.isAnomaly,
              },
            ],
          },
          {
            id: 'spec-elec',
            category: 'Motor Vertical & Vibração',
            items: [
              { label: 'Motor Flangeado', value: 'WEG W22 V1 IE4 • 4 Polos • IP66' },
              { label: 'Potência / Rotação', value: `${data.powerKw.toFixed(1)} kW • ${rpm} RPM` },
              {
                label: 'Corrente / Rendimento',
                value: `${data.currentAmp.toFixed(1)} A • ${data.efficiencyPct.toFixed(1)}%`,
              },
              {
                label: 'Vibração Radial',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 5.0,
              },
            ],
          },
        ],
      };
    }

    // 3. MOTOR #07 — Motor Laminador Principal
    case 'eq-007': {
      const rpm = Math.round(1782 + (data.powerKw - 42) * 4);
      const torqueNm = Math.round((data.powerKw * 9550) / Math.max(600, rpm));
      return buildIndustrialAssetCatalog({
        ariaLabel: `Modelo 3D interativo do ${assetCode} — ${assetName}`,
        cameraPos: [2.4, 1.5, 3.3],
        hudMetrics: [
          { value: String(torqueNm), unit: 'N·m' },
          { value: data.currentAmp.toFixed(1), unit: 'A' },
          { value: String(rpm), unit: 'RPM' },
        ],
        modelSeries: 'WEG Master Line HGF 315L IE4',
        data,
        tempLimit,
        sealStatus,
        motorStatus,
        parts: [
          {
            id: 'suction_volute',
            num: '1',
            title: 'Eixo/Flange LA',
            subtitle: 'Ponta de Eixo Laminador Chavetada',
            material: 'Aço Liga Forjado SAE 4340',
            pos: [-1.32, 0.25, 0.3],
            exp: [-0.82, 0, 0],
            cam: [-1.15, 0, 0],
            specs: [
              { label: 'Torque', value: `${torqueNm} N·m` },
              { label: 'Eixo LA', value: 'Ø 95 mm SAE 4340' },
              { label: 'Rolamento LA', value: 'NU 322 Cilíndrico' },
              { label: 'Acoplamento', value: 'Engrenagem Flex' },
            ],
          },
          {
            id: 'impeller',
            num: '2',
            title: 'Rotor Gaiola',
            subtitle: 'Núcleo Magnético & Barras Cobre',
            material: 'Chapa Silício + Cobre Eletrolítico',
            pos: [-0.15, -0.1, 0.55],
            exp: [-0.25, 0, 0],
            cam: [-0.1, 0, 0],
            specs: [
              { label: 'Rotação', value: `${rpm} RPM` },
              { label: 'Rendimento', value: `${data.efficiencyPct.toFixed(1)}%` },
              { label: 'Polos', value: '4 Polos • Fator 0.89' },
              { label: 'Balanceam.', value: 'Grau G1.0 ISO' },
            ],
          },
          {
            id: 'seal_bearing',
            num: '3',
            title: 'Estator/Aletas',
            subtitle: 'Carcaça Aletada Alta Dissipação',
            material: 'Ferro Fundido Cinzento FC-250',
            pos: [0.15, 0.58, 0.42],
            exp: [0.2, 0, 0],
            cam: [0.1, 0.1, 0],
            status: sealStatus,
            specs: [
              {
                label: 'Temp. Enrol.',
                value: `${formatSensorReading(data.temperatureC, 1)} °C`,
                isAlert: data.isAnomaly,
              },
              {
                label: 'Vibração RMS',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 5.0,
              },
              { label: 'Isolamento', value: 'Classe H (180 °C)' },
              { label: 'Sensores', value: '6x PT100 Estator' },
            ],
          },
          {
            id: 'motor_drive',
            num: '4',
            title: 'Trocador/Bornes',
            subtitle: 'Caixa de Ligação & Ventilação',
            material: 'Aço Carbono IP66 + Defletor',
            pos: [1.18, 0.72, 0.25],
            exp: [0.82, 0, 0],
            cam: [1.0, 0.2, 0],
            status: motorStatus,
            specs: [
              { label: 'Potência', value: `${data.powerKw.toFixed(1)} kW` },
              { label: 'Corrente', value: `${data.currentAmp.toFixed(1)} A` },
              { label: 'Alimentação', value: '440V • Inversor VFD' },
              { label: 'Refrigeração', value: 'IC416 Forçada' },
            ],
          },
        ],
      });
    }

    // 4. COMPRESSOR #01 — Compressor Parafuso Central
    case 'eq-001': {
      const cfm = (data.powerKw * 0.175).toFixed(1);
      const bar = (7.8 + (data.powerKw - 36) * 0.08).toFixed(2);
      const rpm = Math.round(2960 + (data.powerKw - 36.5) * 8);
      return buildIndustrialAssetCatalog({
        ariaLabel: `Modelo 3D interativo do ${assetCode} — ${assetName}`,
        cameraPos: [2.5, 1.62, 3.45],
        hudMetrics: [
          { value: cfm, unit: 'm³/min' },
          { value: bar, unit: 'bar' },
          { value: String(rpm), unit: 'RPM' },
        ],
        modelSeries: 'Atlas Copco GA 37 VSD+ Parafuso',
        data,
        tempLimit,
        sealStatus,
        motorStatus,
        parts: [
          {
            id: 'suction_volute',
            num: '1',
            title: 'Reservatório Ar',
            subtitle: 'Vaso Pulmão Horizontal ASME',
            material: 'Aço Carbono ASTM A516 Gr.70',
            pos: [-0.2, -0.58, 0.54],
            exp: [0, -0.42, 0],
            cam: [-0.1, -0.5, 0],
            specs: [
              { label: 'Pressão Rede', value: `${bar} bar` },
              { label: 'Volume Vaso', value: '500 Litros ASME' },
              { label: 'Ponto Orvalho', value: '+3.0 °C (Secador)' },
              { label: 'Válvula Seg.', value: '10.5 bar Calibr.' },
            ],
          },
          {
            id: 'impeller',
            num: '2',
            title: 'Parafusos Duplos',
            subtitle: 'Unidade Compressora Helicoidal',
            material: 'Aço CrMo Retificado 4/6 Lóbulos',
            pos: [-0.88, 0.34, 0.36],
            exp: [-0.68, 0.15, 0],
            cam: [-0.85, 0.25, 0],
            specs: [
              { label: 'Descarga Ar', value: `${cfm} m³/min` },
              { label: 'Rotação', value: `${rpm} RPM` },
              { label: 'Rendimento', value: `${data.efficiencyPct.toFixed(1)}%` },
              { label: 'Injeção Óleo', value: 'Sintético Roto-X' },
            ],
          },
          {
            id: 'seal_bearing',
            num: '3',
            title: 'Separador Ar/Óleo',
            subtitle: 'Vaso Coalescente & Termostática',
            material: 'Aço P265GH + Fibra Borossilicato',
            pos: [0.02, 0.68, 0.32],
            exp: [0, 0.42, 0],
            cam: [0, 0.35, 0],
            status: sealStatus,
            specs: [
              {
                label: 'Temp. Elemento',
                value: `${formatSensorReading(data.temperatureC, 1)} °C`,
                isAlert: data.isAnomaly,
              },
              {
                label: 'Vibração RMS',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 5.1,
              },
              { label: ' residual Óleo', value: '< 2 ppm' },
              { label: ' ΔP Filtro', value: '0.18 bar Nominal' },
            ],
          },
          {
            id: 'motor_drive',
            num: '4',
            title: 'Motor VSD PM',
            subtitle: 'Ímãs Permanentes Refrigerado Óleo',
            material: 'Carcaça Selada IP66 IE5',
            pos: [1.05, 0.38, 0.3],
            exp: [0.75, 0.15, 0],
            cam: [0.95, 0.22, 0],
            status: motorStatus,
            specs: [
              { label: 'Potência', value: `${data.powerKw.toFixed(1)} kW` },
              { label: 'Corrente', value: `${data.currentAmp.toFixed(1)} A` },
              { label: 'Controle', value: 'Inversor VSD+' },
              { label: 'Grau Prot.', value: 'IP66 • IE5' },
            ],
          },
        ],
      });
    }

    // 5. TURBINA #04 — Turbina de Cogeração a Vapor
    case 'eq-004': {
      const steamTh = (data.powerKw * 0.42).toFixed(1);
      const bar = (41.5 + (data.powerKw - 51) * 0.12).toFixed(1);
      const rpm = Math.round(3600 + (data.powerKw - 51) * 5);
      return buildIndustrialAssetCatalog({
        ariaLabel: `Modelo 3D interativo da ${assetCode} — ${assetName}`,
        cameraPos: [2.5, 1.58, 3.45],
        hudMetrics: [
          { value: steamTh, unit: 't/h' },
          { value: bar, unit: 'bar' },
          { value: String(rpm), unit: 'RPM' },
        ],
        modelSeries: 'Siemens SST-110 Cogeração Multiestágio',
        data,
        tempLimit,
        sealStatus,
        motorStatus,
        parts: [
          {
            id: 'suction_volute',
            num: '1',
            title: 'Admissão Vapor',
            subtitle: 'Válvula Governadora & Câmara HP',
            material: 'Aço CrMoV ASTM A356 Gr.9',
            pos: [-1.25, 0.68, 0.28],
            exp: [-0.85, 0.18, 0],
            cam: [-1.15, 0.2, 0],
            specs: [
              { label: 'Vapor Vivo', value: `${steamTh} t/h` },
              { label: 'Pressão Adm.', value: `${bar} bar` },
              { label: 'Superaquec.', value: '420 °C Vapor HP' },
              { label: 'Governor', value: 'Woodward Digital' },
            ],
          },
          {
            id: 'impeller',
            num: '2',
            title: 'Rotor 5 Estágios',
            subtitle: 'Discos Palhetados & Eixo Forjado',
            material: 'Inox Martensítico 17-4PH / CrNiMo',
            pos: [-0.15, 0.12, 0.52],
            exp: [-0.15, 0.35, 0],
            cam: [-0.15, 0.05, 0],
            specs: [
              { label: 'Estágios', value: '5 Rodas Ação/Reaç.' },
              { label: 'Rotação Sínc.', value: `${rpm} RPM` },
              { label: 'Eficiência Is.', value: `${data.efficiencyPct.toFixed(1)}%` },
              { label: 'Folga Axial', value: '0.42 mm Nominal' },
            ],
          },
          {
            id: 'seal_bearing',
            num: '3',
            title: 'Mancal Escora',
            subtitle: 'Sapatas Oscilantes Tilting-Pad',
            material: 'Metal Patente Babbitt + Labirinto',
            pos: [0.68, 0.44, 0.34],
            exp: [0.35, 0, 0],
            cam: [0.55, 0.05, 0],
            status: sealStatus,
            specs: [
              {
                label: 'Temp. Babbitt',
                value: `${formatSensorReading(data.temperatureC, 1)} °C`,
                isAlert: data.isAnomaly,
              },
              {
                label: 'Vibração Eixo',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 5.0,
              },
              { label: 'Óleo Lubrif.', value: 'ISO VG 32 Turbina' },
              { label: 'Vedação', value: 'Labirinto Inox' },
            ],
          },
          {
            id: 'motor_drive',
            num: '4',
            title: 'Exaustão/Redutor',
            subtitle: 'Difusor Contrapressão & Saída',
            material: 'Aço Carbono A216 WCB',
            pos: [1.32, 0.58, 0.28],
            exp: [0.85, 0, 0],
            cam: [1.15, 0.12, 0],
            status: motorStatus,
            specs: [
              { label: 'Potência Ger.', value: `${data.powerKw.toFixed(1)} kW` },
              { label: 'Corrente Ger.', value: `${data.currentAmp.toFixed(1)} A` },
              { label: 'Contrapressão', value: '4.2 bar Processo' },
              { label: 'Disponib.', value: '99.8% Contínua' },
            ],
          },
        ],
      });
    }

    // 6. EXAUSTOR #09 — Exaustor Industrial Centrífugo Norte
    case 'eq-009': {
      const airM3h = Math.round(data.powerKw * 1450);
      const mmca = Math.round(185 + data.powerKw * 4.2);
      const rpm = Math.round(1460 + (data.powerKw - 18.5) * 10);
      return buildIndustrialAssetCatalog({
        ariaLabel: `Modelo 3D interativo do ${assetCode} — ${assetName}`,
        cameraPos: [2.55, 1.55, 3.45],
        hudMetrics: [
          { value: airM3h.toLocaleString('pt-BR'), unit: 'm³/h' },
          { value: String(mmca), unit: 'mmCA' },
          { value: String(rpm), unit: 'RPM' },
        ],
        modelSeries: 'Ottec Siroco Heavy-Duty 710',
        data,
        tempLimit,
        sealStatus,
        motorStatus,
        parts: [
          {
            id: 'suction_volute',
            num: '1',
            title: 'Caracol Espiral',
            subtitle: 'Caixa Coletora & Bocal Retangular',
            material: 'Chapa Aço Carbono SAC-350 Epóxi',
            pos: [-0.95, 0.65, 0.42],
            exp: [-0.82, 0, 0],
            cam: [-0.9, 0.12, 0],
            specs: [
              { label: 'Vazão Exaust.', value: `${airM3h.toLocaleString('pt-BR')} m³/h` },
              { label: 'Pressão Est.', value: `${mmca} mmCA` },
              { label: 'Bocal Saída', value: '560 x 400 mm' },
              { label: 'Duto', value: 'Galpão Norte' },
            ],
          },
          {
            id: 'impeller',
            num: '2',
            title: 'Rotor Pás Curvas',
            subtitle: 'Roda Centrífuga 12 Pás Limit-Load',
            material: 'Aço Estrutural ASTM A36 Balanceado',
            pos: [-0.92, -0.15, 0.56],
            exp: [-0.3, 0, 0],
            cam: [-0.85, -0.05, 0],
            specs: [
              { label: 'Diâmetro Roda', value: 'Ø 710 mm' },
              { label: 'Rotação', value: `${rpm} RPM` },
              { label: 'Rendimento', value: `${data.efficiencyPct.toFixed(1)}%` },
              { label: 'Pás', value: '12 Pás Recuadas' },
            ],
          },
          {
            id: 'seal_bearing',
            num: '3',
            title: 'Cavalete Mancais',
            subtitle: 'Mancais Bipartidos SNL Autocomp.',
            material: 'Ferro GGG-40 + Rolam. 22215 E',
            pos: [0.05, 0.35, 0.34],
            exp: [0.22, 0, 0],
            cam: [0.05, 0, 0],
            status: sealStatus,
            specs: [
              {
                label: 'Temp. Mancal',
                value: `${formatSensorReading(data.temperatureC, 1)} °C`,
                isAlert: data.isAnomaly,
              },
              {
                label: 'Vibração RMS',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 5.0,
              },
              { label: 'Arranjo', value: 'AMCA Arranjo 8' },
              { label: 'Graxa', value: 'Lítio Complexo EP2' },
            ],
          },
          {
            id: 'motor_drive',
            num: '4',
            title: 'Motor Ventilação',
            subtitle: 'Trifásico WEG 25 cv 4 Polos',
            material: 'Carcaça 180M Ferro Fundido',
            pos: [1.18, 0.55, 0.25],
            exp: [0.85, 0, 0],
            cam: [1.05, 0.05, 0],
            status: motorStatus,
            specs: [
              { label: 'Potência', value: `${data.powerKw.toFixed(1)} kW` },
              { label: 'Corrente', value: `${data.currentAmp.toFixed(1)} A` },
              { label: 'Acionamento', value: 'Direto Elástico' },
              { label: 'Grau Prot.', value: 'IP55 • IE3' },
            ],
          },
        ],
      });
    }

    // 7. ESTEIRA #02 — Transportador Metálico B
    case 'eq-002': {
      const speedMs = (1.15 + (data.powerKw - 14.2) * 0.04).toFixed(2);
      const tonsH = Math.round(data.powerKw * 12.8);
      const rpm = Math.round(92 + (data.powerKw - 14.2) * 3);
      return buildIndustrialAssetCatalog({
        ariaLabel: `Modelo 3D interativo da ${assetCode} — ${assetName}`,
        cameraPos: [2.45, 1.65, 3.45],
        hudMetrics: [
          { value: speedMs, unit: 'm/s' },
          { value: String(tonsH), unit: 't/h' },
          { value: String(rpm), unit: 'RPM' },
        ],
        modelSeries: 'Metso Belt Conveyor TMB-800',
        data,
        tempLimit,
        sealStatus,
        motorStatus,
        parts: [
          {
            id: 'suction_volute',
            num: '1',
            title: 'Tambor Retorno',
            subtitle: 'Polia Esticadora Traseira',
            material: 'Aço SAE 1045 Usinado + Mancal T',
            pos: [-1.45, 0.24, 0.44],
            exp: [-0.65, 0, 0],
            cam: [-1.25, 0, 0],
            specs: [
              { label: 'Velocidade', value: `${speedMs} m/s` },
              { label: 'Capacidade', value: `${tonsH} t/h` },
              { label: 'Largura Cinta', value: '800 mm EP-400/3' },
              { label: 'Esticamento', value: 'Fuso Rosca Dupla' },
            ],
          },
          {
            id: 'impeller',
            num: '2',
            title: 'Roletes & Cinta',
            subtitle: 'Bateria de Roletes Carga/Retorno',
            material: 'Tubos Aço DIN 2394 + Borracha',
            pos: [-0.15, 0.36, 0.52],
            exp: [0, 0.38, 0],
            cam: [-0.1, 0.08, 0],
            specs: [
              { label: 'Roletes', value: '8x Ø 108 mm Selados' },
              { label: 'Rotação Tamb.', value: `${rpm} RPM` },
              { label: 'Eficiência', value: `${data.efficiencyPct.toFixed(1)}%` },
              { label: 'Alinhamento', value: 'Sensor Óptico OK' },
            ],
          },
          {
            id: 'seal_bearing',
            num: '3',
            title: 'Tambor Motriz',
            subtitle: 'Polia Emborrachada Cerâmica LA',
            material: 'Aço 1045 + Revest. Diamantado',
            pos: [1.18, 0.28, 0.38],
            exp: [0.45, 0, 0],
            cam: [1.05, 0.04, 0],
            status: sealStatus,
            specs: [
              {
                label: 'Temp. Mancal',
                value: `${formatSensorReading(data.temperatureC, 1)} °C`,
                isAlert: data.isAnomaly,
              },
              {
                label: 'Vibração RMS',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 4.9,
              },
              { label: 'Diâmetro', value: 'Ø 320 mm Motriz' },
              { label: 'Mancais', value: 'SKF FSYE 212' },
            ],
          },
          {
            id: 'motor_drive',
            num: '4',
            title: 'Motoredutor',
            subtitle: 'Redutor Eixo Oco Ortogonal SEW',
            material: 'Carcaça GGG-40 + Engren. Cement.',
            pos: [1.32, 0.48, -0.58],
            exp: [0.75, 0.2, -0.35],
            cam: [1.15, 0.15, -0.35],
            status: motorStatus,
            specs: [
              { label: 'Potência', value: `${data.powerKw.toFixed(1)} kW` },
              { label: 'Corrente', value: `${data.currentAmp.toFixed(1)} A` },
              { label: 'Redução', value: 'i = 19.2 : 1 (SEW)' },
              { label: 'Contra-recuo', value: 'Integrado Livre' },
            ],
          },
        ],
      });
    }

    // 8. REDUTOR #05 — Redutor Planetário Moagem
    case 'eq-005': {
      const outRpm = Math.round(48 + (data.powerKw - 24.3) * 0.8);
      const kNm = ((data.powerKw * 9.55) / Math.max(15, outRpm)).toFixed(1);
      return buildIndustrialAssetCatalog({
        ariaLabel: `Modelo 3D interativo do ${assetCode} — ${assetName}`,
        cameraPos: [2.45, 1.55, 3.35],
        hudMetrics: [
          { value: kNm, unit: 'kN·m' },
          { value: '1:36', unit: 'Ratio' },
          { value: String(outRpm), unit: 'RPM' },
        ],
        modelSeries: 'SEW-Eurodrive XP Planetário Moagem',
        data,
        tempLimit,
        sealStatus,
        motorStatus,
        parts: [
          {
            id: 'suction_volute',
            num: '1',
            title: 'Eixo Saída BT',
            subtitle: 'Flange Eixo Baixa Rotação & Braço',
            material: 'Aço CrNiMo 18CrNiMo7-6 Cementado',
            pos: [-1.32, 0.34, 0.34],
            exp: [-0.85, 0, 0],
            cam: [-1.15, 0.04, 0],
            specs: [
              { label: 'Torque Saída', value: `${kNm} kN·m` },
              { label: 'Rotação BT', value: `${outRpm} RPM` },
              { label: 'Fator Serv.', value: 'fs = 2.15 Pesado' },
              { label: 'Retentor', value: 'Viton Duplo Lab.' },
            ],
          },
          {
            id: 'impeller',
            num: '2',
            title: 'Trem Planetário',
            subtitle: 'Engrenagem Solar & 3 Satélites',
            material: 'Aço 17CrNiMo6 Retificado DIN 5',
            pos: [-0.18, 0.06, 0.56],
            exp: [-0.22, 0, 0],
            cam: [-0.15, 0.04, 0],
            specs: [
              { label: 'Relação', value: 'i = 36.4 : 1' },
              { label: 'Satélites', value: '3x Engren. Helicoi.' },
              { label: 'Eficiência', value: `${data.efficiencyPct.toFixed(1)}%` },
              { label: 'Partículas', value: 'Sensor Fe Limpo' },
            ],
          },
          {
            id: 'seal_bearing',
            num: '3',
            title: 'Coroa/Cárter',
            subtitle: 'Carcaça Dentada Interna & Óleo',
            material: 'Ferro Fundido Nodular GGG-50',
            pos: [0.12, 0.66, 0.38],
            exp: [0.22, 0, 0],
            cam: [0.05, 0.12, 0],
            status: sealStatus,
            specs: [
              {
                label: 'Temp. Cárter',
                value: `${formatSensorReading(data.temperatureC, 1)} °C`,
                isAlert: data.isAnomaly,
              },
              {
                label: 'Vibração Eng.',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 5.2,
              },
              { label: 'Óleo Sint.', value: 'CLP PG ISO VG 320' },
              { label: 'Nível Visor', value: '96% Nominal' },
            ],
          },
          {
            id: 'motor_drive',
            num: '4',
            title: 'Entrada Alta',
            subtitle: 'Campânula & Motor Primário 1750 RPM',
            material: 'Aço SAE 4140 + Carcaça 180L',
            pos: [1.18, 0.52, 0.26],
            exp: [0.85, 0, 0],
            cam: [1.05, 0.06, 0],
            status: motorStatus,
            specs: [
              { label: 'Potência', value: `${data.powerKw.toFixed(1)} kW` },
              { label: 'Corrente', value: `${data.currentAmp.toFixed(1)} A` },
              { label: 'Rotação Ent.', value: '1755 RPM (4P)' },
              { label: 'Lubrificação', value: 'Bomba Forçada' },
            ],
          },
        ],
      });
    }

    // 9. GERADOR #01 — Gerador Auxiliar Síncrono
    case 'eq-010': {
      const kva = (data.powerKw / 0.8).toFixed(1);
      return buildIndustrialAssetCatalog({
        ariaLabel: `Modelo 3D interativo do ${assetCode} — ${assetName}`,
        cameraPos: [2.45, 1.55, 3.4],
        hudMetrics: [
          { value: kva, unit: 'kVA' },
          { value: '60.0', unit: 'Hz' },
          { value: '1800', unit: 'RPM' },
        ],
        modelSeries: 'WEG GTA 250 Alternador Síncrono Brushless',
        data,
        tempLimit,
        sealStatus,
        motorStatus,
        parts: [
          {
            id: 'suction_volute',
            num: '1',
            title: 'Flange SAE/Disco',
            subtitle: 'Acoplamento Volante SAE #1',
            material: 'Ferro Nodular + Discos Aço Mola',
            pos: [-1.28, 0.36, 0.34],
            exp: [-0.82, 0, 0],
            cam: [-1.15, 0.05, 0],
            specs: [
              { label: 'Potência Ap.', value: `${kva} kVA` },
              { label: 'Frequência', value: '60.00 Hz ±0.05' },
              { label: 'Fator Pot.', value: 'cos φ = 0.80' },
              { label: 'Padrão SAE', value: 'Flange SAE 1 / 14"' },
            ],
          },
          {
            id: 'impeller',
            num: '2',
            title: 'Rotor Saliente',
            subtitle: '4 Polos Bobinados & Gaiola Amort.',
            material: 'Cobre Classe H Impregnado VPI',
            pos: [-0.15, -0.05, 0.56],
            exp: [-0.24, 0, 0],
            cam: [-0.12, 0, 0],
            specs: [
              { label: 'Rotação Sínc.', value: '1800 RPM (4P)' },
              { label: 'Rendimento', value: `${data.efficiencyPct.toFixed(1)}%` },
              { label: 'THD Tensão', value: '< 1.8% Linear' },
              { label: 'Excitação', value: 'Brushless PMG' },
            ],
          },
          {
            id: 'seal_bearing',
            num: '3',
            title: 'Estator/Mancal',
            subtitle: 'Armadura Principal & Rolamento',
            material: 'Aço Silício Grão Orientado',
            pos: [0.35, 0.54, 0.4],
            exp: [0.22, 0, 0],
            cam: [0.25, 0.08, 0],
            status: sealStatus,
            specs: [
              {
                label: 'Temp. Fase R',
                value: `${formatSensorReading(data.temperatureC, 1)} °C`,
                isAlert: data.isAnomaly,
              },
              {
                label: 'Vibração RMS',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 5.0,
              },
              { label: 'Tensão Saída', value: '480V Trifásico' },
              { label: 'Isolação', value: 'Classe H VPI' },
            ],
          },
          {
            id: 'motor_drive',
            num: '4',
            title: 'Painel AVR/Barras',
            subtitle: 'Regulador Digital Tensão & Excitatriz',
            material: 'Gabinete Aço IP54 + Isoladores Epóxi',
            pos: [0.22, 0.92, 0.26],
            exp: [0.75, 0.25, 0],
            cam: [0.3, 0.5, 0],
            status: motorStatus,
            specs: [
              { label: 'Potência At.', value: `${data.powerKw.toFixed(1)} kW` },
              { label: 'Corrente Lin.', value: `${data.currentAmp.toFixed(1)} A` },
              { label: 'Regulação AVR', value: '±0.5% Digital' },
              { label: 'Sincronismo', value: 'Pronto Paralelo' },
            ],
          },
        ],
      });
    }

    // 10. PRENSA #06 — Prensa Hidráulica 400T
    case 'eq-006': {
      const forceT = Math.round(365 + (data.powerKw - 10) * 18);
      const bar = Math.round(235 + (data.powerKw - 10) * 9);
      const cpm = Math.round(14 + data.powerKw * 0.4);
      return buildIndustrialAssetCatalog({
        ariaLabel: `Modelo 3D interativo da ${assetCode} — ${assetName}`,
        cameraPos: [2.65, 1.55, 3.6],
        hudMetrics: [
          { value: String(forceT), unit: 'ton' },
          { value: String(bar), unit: 'bar' },
          { value: String(cpm), unit: 'ciclos/m' },
        ],
        modelSeries: 'Schuler HPX-400T Quatro Colunas',
        data,
        tempLimit,
        sealStatus,
        motorStatus,
        parts: [
          {
            id: 'suction_volute',
            num: '1',
            title: 'Mesa & Matriz',
            subtitle: 'Base Inferior T-Slot & Almofada',
            material: 'Aço Forjado SAE 1045 / H13',
            pos: [-0.45, -0.62, 0.52],
            exp: [0, -0.38, 0],
            cam: [0, -0.52, 0],
            specs: [
              { label: 'Força Prens.', value: `${forceT} Toneladas` },
              { label: 'Mesa Útil', value: '1600 x 1200 mm' },
              { label: 'Paralelismo', value: '0.03 mm/m OK' },
              { label: 'Cortina Luz', value: 'Categoria 4 PLe' },
            ],
          },
          {
            id: 'impeller',
            num: '2',
            title: 'Martelo/Colunas',
            subtitle: 'Placa Móvel Guiada em 4 Colunas',
            material: 'Aço Cromo Duro Ø 140 mm + Bronze',
            pos: [-0.55, 0.05, 0.52],
            exp: [0, 0.05, 0],
            cam: [0, 0, 0],
            specs: [
              { label: 'Cadência', value: `${cpm} ciclos/min` },
              { label: 'Curso Máx.', value: '450 mm Servo' },
              { label: 'Eficiência', value: `${data.efficiencyPct.toFixed(1)}%` },
              { label: 'Buchas Guia', value: 'Bronze Grafitado' },
            ],
          },
          {
            id: 'seal_bearing',
            num: '3',
            title: 'Cilindro 400T',
            subtitle: 'Êmbolo Principal Dupla Ação',
            material: 'Aço Liga Forjado + Gaxetas PTFE',
            pos: [0.05, 0.78, 0.38],
            exp: [0, 0.55, 0],
            cam: [0, 0.62, 0],
            status: sealStatus,
            specs: [
              {
                label: 'Temp. Óleo',
                value: `${formatSensorReading(data.temperatureC, 1)} °C`,
                isAlert: data.isAnomaly,
              },
              {
                label: 'Vibração Estr.',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 5.2,
              },
              { label: 'Pressão Hidr.', value: `${bar} bar (Máx 280)` },
              { label: 'Válvula Prop.', value: 'Bosch Rexroth' },
            ],
          },
          {
            id: 'motor_drive',
            num: '4',
            title: 'Unid. Hidráulica',
            subtitle: 'Bomba Pistões Axiais & Reservatório',
            material: 'Bloco Manifold Aço + Motor 15 cv',
            pos: [1.08, -0.15, 0.35],
            exp: [0.65, 0, 0],
            cam: [0.95, -0.15, 0],
            status: motorStatus,
            specs: [
              { label: 'Potência', value: `${data.powerKw.toFixed(1)} kW` },
              { label: 'Corrente', value: `${data.currentAmp.toFixed(1)} A` },
              { label: 'Fluido', value: 'HLP ISO VG 68' },
              { label: 'Filtragem', value: '3 µm Absoluto' },
            ],
          },
        ],
      });
    }

    // 11. MISTURADOR #11 — Misturador Tanque Inox
    case 'eq-011': {
      const volL = 4500;
      const bar = (1.85 + (data.powerKw - 7.7) * 0.08).toFixed(2);
      const rpm = Math.round(118 + (data.powerKw - 7.7) * 6);
      return buildIndustrialAssetCatalog({
        ariaLabel: `Modelo 3D interativo do ${assetCode} — ${assetName}`,
        cameraPos: [2.6, 1.52, 3.55],
        hudMetrics: [
          { value: String(volL), unit: 'L' },
          { value: bar, unit: 'bar' },
          { value: String(rpm), unit: 'RPM' },
        ],
        modelSeries: 'Alfa Laval Reator Encamisado Inox 4500L',
        data,
        tempLimit,
        sealStatus,
        motorStatus,
        parts: [
          {
            id: 'suction_volute',
            num: '1',
            title: 'Costado/Camisa',
            subtitle: 'Vaso Vertical Encamisado Sanitário',
            material: 'Aço Inox AISI 316L Polido Ra 0.4',
            pos: [-0.68, -0.15, 0.58],
            exp: [0, -0.35, 0],
            cam: [0, -0.2, 0],
            specs: [
              { label: 'Volume Útil', value: '4.500 Litros' },
              { label: 'Pressão Int.', value: `${bar} bar` },
              { label: 'Acabamento', value: 'Sanitário 316L' },
              { label: 'Camisa Térm.', value: 'Meia-Cana Inox' },
            ],
          },
          {
            id: 'impeller',
            num: '2',
            title: 'Impelidor Duplo',
            subtitle: '2 Estágios Pás Inclinadas 45°',
            material: 'Inox Duplex 316L Eletropolido',
            pos: [0.42, -0.32, 0.54],
            exp: [0, 0.12, 0],
            cam: [0, -0.22, 0],
            specs: [
              { label: 'Rotação Agit.', value: `${rpm} RPM` },
              { label: 'Diâmetro Pás', value: '2x Ø 580 mm' },
              { label: 'Homogeneid.', value: `${data.efficiencyPct.toFixed(1)}%` },
              { label: 'Chicanas', value: '4x Defletores' },
            ],
          },
          {
            id: 'seal_bearing',
            num: '3',
            title: 'Torre & Selo',
            subtitle: 'Selo Duplo Seco Sanitário & Lanterna',
            material: 'Carbeto Silício FDA / Kalrez',
            pos: [-0.42, 0.56, 0.34],
            exp: [0, 0.42, 0],
            cam: [0, 0.48, 0],
            status: sealStatus,
            specs: [
              {
                label: 'Temp. Batelada',
                value: `${formatSensorReading(data.temperatureC, 1)} °C`,
                isAlert: data.isAnomaly,
              },
              {
                label: 'Vibração Eixo',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 5.0,
              },
              { label: 'Selo Topo', value: 'Cartucho Duplo' },
              { label: 'CIP / SIP', value: 'Apto Esteriliz.' },
            ],
          },
          {
            id: 'motor_drive',
            num: '4',
            title: 'Acionam. Topo',
            subtitle: 'Motoredutor Coaxial Vertical 10 cv',
            material: 'Inox / Epóxi Washdown IP66',
            pos: [0.38, 0.92, 0.28],
            exp: [0, 0.78, 0],
            cam: [0, 0.78, 0],
            status: motorStatus,
            specs: [
              { label: 'Potência', value: `${data.powerKw.toFixed(1)} kW` },
              { label: 'Corrente', value: `${data.currentAmp.toFixed(1)} A` },
              { label: 'Controle', value: 'Rampa VFD Suave' },
              { label: 'Grau Prot.', value: 'IP66 Washdown' },
            ],
          },
        ],
      });
    }

    // DEFAULT & eq-102 — MOTOBOMBA #102 (Exact Existing KSB MegaCPK 100-250 Model!)
    default: {
      return {
        ariaLabel: 'Modelo 3D interativo da Bomba Centrífuga',
        cameraPos: [2.35, 1.55, 3.35],
        cameraTarget: [-0.1, -0.05, 0],
        hudMetrics: [
          { value: data.flowRateM3h.toFixed(1), unit: 'm³/h' },
          { value: data.headPressureBar.toFixed(2), unit: 'bar' },
          { value: String(data.rpm), unit: 'RPM' },
        ],
        hotspots: [
          {
            id: 'suction_volute',
            badgeNumber: '1',
            title: 'Voluta',
            subtitle: 'Carcaça Espiral DN100/80',
            material: 'Ferro Fundido Nodular GGG-40',
            status: 'normal',
            basePosition: [-1.42, 0.58, 0.28],
            explodedOffsetX: -0.95,
            cameraTargetOffset: [-1.25, 0.1, 0],
            specs: [
              { label: 'Vazão', value: `${data.flowRateM3h.toFixed(1)} m³/h` },
              { label: 'Pressão', value: `${data.headPressureBar.toFixed(2)} bar` },
              { label: 'Sucção/Rec.', value: 'DN100 / DN80' },
              { label: 'Classe', value: 'PN16 (16 bar)' },
            ],
          },
          {
            id: 'impeller',
            badgeNumber: '2',
            title: 'Rotor',
            subtitle: 'Impelidor Fechado 7 Pás',
            material: 'Bronze Naval / Inox AISI 316L',
            status: 'normal',
            basePosition: [-1.28, -0.12, 0.48],
            explodedOffsetX: -0.35,
            cameraTargetOffset: [-1.1, -0.05, 0],
            specs: [
              { label: 'Diâmetro', value: 'Ø 260 mm' },
              { label: 'Rotação', value: `${data.rpm} RPM` },
              { label: 'Rendimento', value: `${data.efficiencyPct.toFixed(1)}%` },
              { label: 'NPSHr', value: '3.2 mca' },
            ],
          },
          {
            id: 'seal_bearing',
            badgeNumber: '3',
            title: 'Mancal/Selo',
            subtitle: 'Selo Cartucho & Rolamentos',
            material: 'Carbeto de Silício (SiC / Viton)',
            status: data.isAnomaly ? 'critical' : 'normal',
            basePosition: [-0.36, 0.42, 0.34],
            explodedOffsetX: 0.12,
            cameraTargetOffset: [-0.35, 0.05, 0],
            specs: [
              {
                label: 'Temperatura',
                value: `${formatSensorReading(data.temperatureC, 1)} °C`,
                isAlert: data.isAnomaly,
              },
              {
                label: 'Vibração RMS',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s`,
                isAlert: data.vibrationMms > 5.0,
              },
              { label: 'Rolamentos', value: '2x SKF 7309 BEP' },
              { label: 'Lubrificação', value: 'ISO VG 46' },
            ],
          },
          {
            id: 'motor_drive',
            badgeNumber: '4',
            title: 'Motor IE4',
            subtitle: 'Trifásico WEG W22 2 Polos',
            material: 'Carcaça 225S/M Ferro Fundido FC-200',
            status: motorStatus,
            basePosition: [1.18, 0.68, 0.25],
            explodedOffsetX: 0.85,
            cameraTargetOffset: [1.05, 0.08, 0],
            specs: [
              { label: 'Potência', value: `${data.powerKw.toFixed(1)} kW (65 cv)` },
              { label: 'Corrente', value: `${data.currentAmp.toFixed(1)} A` },
              { label: 'Tensão/Freq.', value: '380/660V • 60Hz' },
              { label: 'Grau Prot.', value: 'IP66 • Isol. F' },
            ],
          },
        ],
        datasheet: [
          {
            id: 'spec-hyd',
            category: 'Hidráulica & Processo',
            items: [
              { label: 'Modelo / Série', value: 'KSB MegaCPK 100-250' },
              {
                label: 'Vazão em Operação',
                value: `${data.flowRateM3h.toFixed(1)} m³/h (Nom. 190 m³/h)`,
              },
              {
                label: 'Pressão / Altura Man.',
                value: `${data.headPressureBar.toFixed(2)} bar (${(data.headPressureBar * 10.197).toFixed(1)} mca)`,
              },
              { label: 'Bocais (DIN EN 1092)', value: 'Sucção DN100 • Recalque DN80 • PN16' },
            ],
          },
          {
            id: 'spec-mech',
            category: 'Conjunto Rotativo & Materiais',
            items: [
              { label: 'Carcaça Voluta', value: 'Ferro Fundido Nodular GGG-40' },
              { label: 'Rotor Centrífugo', value: 'Fechado Ø 260 mm • 7 Pás • Inox 316L' },
              { label: 'Selo Mecânico', value: 'Cartucho SiC / SiC / Viton (API 682)' },
              {
                label: 'Temp. Mancal / Selo',
                value: `${formatSensorReading(data.temperatureC, 1)} °C (Máx. ${tempLimit.toFixed(0)} °C)`,
                isAlert: data.isAnomaly,
              },
            ],
          },
          {
            id: 'spec-elec',
            category: 'Motorização & Vibração',
            items: [
              { label: 'Motor Acoplado', value: 'WEG W22 IE4 • Carcaça 225S/M • IP66' },
              {
                label: 'Potência / Rotação',
                value: `${data.powerKw.toFixed(1)} kW (65 cv) • ${data.rpm} RPM`,
              },
              {
                label: 'Corrente / Rendimento',
                value: `${data.currentAmp.toFixed(1)} A • ${data.efficiencyPct.toFixed(1)}%`,
              },
              {
                label: 'Vibração Global RMS',
                value: `${formatSensorReading(data.vibrationMms, 2)} mm/s (ISO 10816)`,
                isAlert: data.vibrationMms > 5.0,
              },
            ],
          },
        ],
      };
    }
  }
}

interface CompactPartInput {
  readonly id: PumpHotspotConfig['id'];
  readonly num: string;
  readonly title: string;
  readonly subtitle: string;
  readonly material: string;
  readonly status?: 'normal' | 'warning' | 'critical';
  readonly pos: readonly [number, number, number];
  readonly exp: readonly [number, number, number];
  readonly cam: readonly [number, number, number];
  readonly specs: PumpHotspotConfig['specs'];
}

function buildIndustrialAssetCatalog(cfg: {
  ariaLabel: string;
  cameraPos: readonly [number, number, number];
  hudMetrics: readonly Asset3dHudMetric[];
  modelSeries: string;
  data: PumpLiveTelemetryInput;
  tempLimit: number;
  sealStatus: 'normal' | 'warning' | 'critical';
  motorStatus: 'normal' | 'warning' | 'critical';
  parts: readonly [CompactPartInput, CompactPartInput, CompactPartInput, CompactPartInput];
}): Asset3dCatalogEntry {
  const hotspots: PumpHotspotConfig[] = cfg.parts.map((p) => ({
    id: p.id,
    badgeNumber: p.num,
    title: p.title,
    subtitle: p.subtitle,
    material: p.material,
    status: p.status ?? 'normal',
    basePosition: p.pos,
    explodedOffsetX: p.exp[0],
    explodedOffset: p.exp,
    cameraTargetOffset: p.cam,
    specs: p.specs,
  }));

  const [p1, p2, p3, p4] = cfg.parts;
  return {
    ariaLabel: cfg.ariaLabel,
    cameraPos: cfg.cameraPos,
    cameraTarget: [0, 0, 0],
    hudMetrics: cfg.hudMetrics,
    hotspots,
    datasheet: [
      {
        id: 'spec-proc',
        category: 'Processo & Desempenho',
        items: [
          { label: 'Modelo / Série', value: cfg.modelSeries },
          p1.specs[0],
          p1.specs[1],
          p2.specs[0],
        ],
      },
      {
        id: 'spec-mech',
        category: 'Conjunto Mecânico & Materiais',
        items: [
          { label: p1.title, value: p1.material },
          { label: p2.title, value: p2.material },
          { label: p3.title, value: p3.material },
          {
            label: 'Temperatura Operacional',
            value: `${formatSensorReading(cfg.data.temperatureC, 1)} °C (Máx. ${cfg.tempLimit.toFixed(0)} °C)`,
            isAlert: cfg.data.isAnomaly,
          },
        ],
      },
      {
        id: 'spec-elec',
        category: 'Acionamento & Vibração',
        items: [
          { label: p4.title, value: p4.subtitle },
          {
            label: 'Potência / Corrente',
            value: `${cfg.data.powerKw.toFixed(1)} kW • ${cfg.data.currentAmp.toFixed(1)} A`,
          },
          { label: 'Eficiência Operacional', value: `${cfg.data.efficiencyPct.toFixed(1)}%` },
          {
            label: 'Vibração Global RMS',
            value: `${formatSensorReading(cfg.data.vibrationMms, 2)} mm/s (ISO 10816)`,
            isAlert: cfg.data.vibrationMms > 5.0,
          },
        ],
      },
    ],
  };
}
