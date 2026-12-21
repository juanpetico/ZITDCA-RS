import {
  CalendarDaysIcon,
  CarIcon,
  ChartColumnIcon,
  FileTextIcon,
  GlobeIcon,
  HouseIcon,
  PackageIcon,
  WalletIcon,
  WrenchIcon,
  type LucideIcon,
} from 'lucide-react';

export interface Seccion {
  to: '/' | '/ordenes' | '/agenda' | '/presupuestos' | '/clientes' | '/repuestos' | '/caja' | '/informes' | '/sitio-web';
  label: string;
  /** Etiqueta corta para la barra inferior del celular. */
  corto: string;
  icon: LucideIcon;
  /** Fase de PLAN-ADMIN.md en la que se construye. */
  fase: number;
  descripcion: string;
  /** Otras rutas en las que esta sección se marca como activa. */
  incluye?: string[];
}

/** Secciones del admin, en el orden del mockup. */
export const SECCIONES: Seccion[] = [
  {
    to: '/',
    label: 'Hoy',
    corto: 'Hoy',
    icon: HouseIcon,
    fase: 7,
    descripcion: 'Elevadores, órdenes activas, agenda del día, pendientes y lo que falta por cobrar.',
  },
  {
    to: '/ordenes',
    label: 'Órdenes de trabajo',
    corto: 'Órdenes',
    icon: WrenchIcon,
    fase: 3,
    descripcion: 'Recepción desde el celular, fotos, estados, ítems y aviso por WhatsApp.',
  },
  {
    to: '/agenda',
    label: 'Agenda',
    corto: 'Agenda',
    icon: CalendarDaysIcon,
    fase: 7,
    descripcion: 'Citas del día por elevador, vinculadas a cliente, vehículo u orden.',
  },
  {
    to: '/presupuestos',
    label: 'Presupuestos',
    corto: 'Presup.',
    icon: FileTextIcon,
    fase: 4,
    descripcion: 'Presupuestos con link de aprobación por WhatsApp o registro manual.',
  },
  {
    to: '/clientes',
    label: 'Clientes y vehículos',
    corto: 'Clientes',
    icon: CarIcon,
    fase: 2,
    incluye: ['/vehiculos'],
    descripcion: 'Personas y empresas, sus vehículos y la búsqueda por patente.',
  },
  {
    to: '/repuestos',
    label: 'Repuestos',
    corto: 'Repuestos',
    icon: PackageIcon,
    fase: 8,
    descripcion: 'Stock liviano con alerta de mínimo y catálogo de servicios.',
  },
  {
    to: '/caja',
    label: 'Caja y pagos',
    corto: 'Caja',
    icon: WalletIcon,
    fase: 5,
    descripcion: 'Ingresos, gastos, abonos, saldos por orden y cierre diario.',
  },
  {
    to: '/informes',
    label: 'Informes',
    corto: 'Informes',
    icon: ChartColumnIcon,
    fase: 6,
    descripcion: 'Historial por cliente o empresa, exportable a PDF y planilla.',
  },
  {
    to: '/sitio-web',
    label: 'Sitio web',
    corto: 'Sitio web',
    icon: GlobeIcon,
    fase: 10,
    descripcion: 'Datos de la página pública: contacto, horario, redes, servicios y precios, trabajos recientes y cifras. Se editan aquí y se publican con un botón.',
  },
];

/** Las que van en la barra inferior del celular; el resto queda en "Más". */
export const SECCIONES_MOVIL: Seccion['to'][] = ['/', '/ordenes', '/clientes', '/caja'];

export function seccion(to: Seccion['to']): Seccion {
  const s = SECCIONES.find((x) => x.to === to);
  if (!s) throw new Error(`Sección desconocida: ${to}`);
  return s;
}

/** ¿La ruta actual pertenece a la sección `to`? */
export function rutaActiva(to: string, pathname: string, incluye: string[] = []): boolean {
  if (to === '/') return pathname === '/';
  return [to, ...incluye].some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
