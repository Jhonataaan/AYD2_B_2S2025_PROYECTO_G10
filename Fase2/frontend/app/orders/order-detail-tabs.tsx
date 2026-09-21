'use client';

import React, { useState } from 'react';
import type { OrderDto, OrderItemDto } from './types';
import { OrderTimeline } from './order-timeline';
import { useSession } from '../features/auth';
import { NotificationHistoryCard } from '../features/notifications';

interface OrderDetailTabsProps {
  order: OrderDto;
  isSupportView?: boolean;
}

type TabType =
  | 'resumen'
  | 'pago'
  | 'factura'
  | 'envio'
  | 'incidencias'
  | 'notificaciones';

export function OrderDetailTabs({ order, isSupportView = false }: OrderDetailTabsProps) {
  const [activeTab, setActiveTab] = useState<TabType>('resumen');
  const { user } = useSession();
  const canViewNotificationHistory =
    !isSupportView && Boolean(user?.roles.includes('CLIENT'));

  const tabs: { id: TabType; label: string; badge?: string }[] = [
    { id: 'resumen', label: 'Resumen e Historial' },
    { id: 'pago', label: 'Pago (PayKlik)', badge: 'Ticket Pagos' },
    { id: 'factura', label: 'Facturación SAT', badge: 'Ticket SAT' },
    { id: 'envio', label: 'Despacho (LogiExpress)', badge: 'Ticket Envíos' },
    { id: 'incidencias', label: 'Incidencias / Devoluciones', badge: 'Ticket Devoluciones' },
    { id: 'notificaciones', label: 'Notificaciones', badge: 'Ticket Mensajería' },
  ];

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      {/* Tab Navigation */}
      <div className="flex border-b border-slate-200 bg-slate-50/50 overflow-x-auto scrollbar-thin">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-3.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                isActive
                  ? 'border-blue-600 text-blue-600 bg-white'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/50'
              }`}
            >
              <span>{tab.label}</span>
              {tab.badge && (
                <span className="hidden sm:inline-block text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 font-normal">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="p-6">
        {activeTab === 'resumen' && (
          <div className="space-y-8">
            {/* Products Table (Snapshot) */}
            <div>
              <h3 className="text-base font-semibold text-slate-900 mb-3 flex items-center justify-between">
                <span>Artículos de la compra (Snapshot inmutable)</span>
                <span className="text-xs text-slate-500 font-normal">
                  {order.items.length} {order.items.length === 1 ? 'producto' : 'productos'}
                </span>
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-sm text-slate-600">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Producto</th>
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3 text-center">Cantidad</th>
                      <th className="px-4 py-3 text-right">Precio Unitario</th>
                      <th className="px-4 py-3 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {order.items.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/50">
                        <td className="px-4 py-3.5 font-medium text-slate-900">
                          <div>{item.productName}</div>
                          {item.attributes && (
                            <div className="text-xs text-slate-400 mt-0.5">
                              {Object.entries(item.attributes)
                                .map(([k, v]) => `${k}: ${v}`)
                                .join(' | ')}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-slate-500">
                          {item.sku}
                        </td>
                        <td className="px-4 py-3.5 text-center font-medium text-slate-900">
                          {item.quantity}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-600">
                          {item.unitPriceFormatted || `GTQ ${(item.unitPrice.amountMinor / 100).toFixed(2)}`}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-semibold text-slate-900">
                          {item.subtotalFormatted || `GTQ ${(item.subtotal.amountMinor / 100).toFixed(2)}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50/80 border-t border-slate-200">
                    <tr>
                      <td colSpan={4} className="px-4 py-3 font-semibold text-slate-900 text-right">
                        Total de la orden:
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-base text-blue-600 text-right">
                        {order.totalFormatted || `GTQ ${(order.total.amountMinor / 100).toFixed(2)}`}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* General Metadata */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 bg-slate-50 rounded-lg border border-slate-200 text-sm">
              <div>
                <span className="block text-xs font-medium text-slate-500 uppercase">Canal de origen</span>
                <span className="font-semibold text-slate-800">{order.channel}</span>
              </div>
              <div>
                <span className="block text-xs font-medium text-slate-500 uppercase">Reserva vinculada</span>
                <span className="font-mono text-slate-800">
                  {order.reservationId || 'Sin reserva asignada'}
                </span>
              </div>
              <div>
                <span className="block text-xs font-medium text-slate-500 uppercase">Fecha de registro</span>
                <span className="text-slate-800">
                  {new Date(order.createdAt).toLocaleString('es-GT', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>
              </div>
            </div>

            {/* Timeline */}
            <div>
              <h3 className="text-base font-semibold text-slate-900 mb-2">
                Línea de tiempo de estados
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Registro secuencial de cambios de estado auditados con marca de tiempo UTC.
              </p>
              <OrderTimeline history={order.history} />
            </div>
          </div>
        )}

        {activeTab === 'pago' && (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-blue-50/60 border border-blue-100 flex items-start gap-3">
              <div>
                <h4 className="text-sm font-semibold text-blue-950">
                  Módulo de Pagos Resiliente — PayKlik (Contenedor reservado)
                </h4>
                <p className="text-xs text-blue-800 mt-1">
                  Este contenedor aloja la información de la transacción con PayKlik, la tokenización segura y la auditoría append-only implementada por el ticket correspondiente.
                </p>
              </div>
            </div>

            <div className="p-5 border border-slate-200 rounded-lg bg-slate-50/50 space-y-3">
              <div className="flex justify-between items-center pb-2 border-b border-slate-200 text-sm">
                <span className="text-slate-500">Estado del pago en la orden:</span>
                <span className="font-semibold text-slate-800">{order.status}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-slate-200 text-sm">
                <span className="text-slate-500">Monto total a cobrar:</span>
                <span className="font-mono font-bold text-slate-900">
                  {order.totalFormatted || `GTQ ${(order.total.amountMinor / 100).toFixed(2)}`}
                </span>
              </div>
              <div className="text-xs text-slate-400 italic">
                * Conforme a la política de cumplimiento RES-10, nunca se almacenan números completos de tarjeta ni códigos CVV.
              </div>
            </div>
          </div>
        )}

        {activeTab === 'factura' && (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-indigo-50/60 border border-indigo-100 flex items-start gap-3">
              <div>
                <h4 className="text-sm font-semibold text-indigo-950">
                  Módulo de Facturación Electrónica — SAT (Contenedor reservado)
                </h4>
                <p className="text-xs text-indigo-800 mt-1">
                  Este contenedor expone el estado de validación del documento XML fiscal con CUI y serie autorizada ante la Superintendencia de Administración Tributaria (SAT).
                </p>
              </div>
            </div>

            <div className="p-5 border border-slate-200 rounded-lg bg-slate-50/50 space-y-3">
              <div className="flex justify-between items-center pb-2 border-b border-slate-200 text-sm">
                <span className="text-slate-500">Estado fiscal de la orden:</span>
                <span className="font-semibold text-slate-800">
                  {order.status === 'CONFIRMED' || order.status === 'DELIVERED'
                    ? 'Factura autorizada'
                    : 'Pendiente de emisión fiscal'}
                </span>
              </div>
              <div className="text-xs text-slate-400 italic">
                * La transmisión a la SAT opera de forma asíncrona mediante Transactional Outbox para no bloquear la compra.
              </div>
            </div>
          </div>
        )}

        {activeTab === 'envio' && (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-sky-50/60 border border-sky-100 flex items-start gap-3">
              <div>
                <h4 className="text-sm font-semibold text-sky-950">
                  Módulo de Logística y Despacho — LogiExpress (Contenedor reservado)
                </h4>
                <p className="text-xs text-sky-800 mt-1">
                  Muestra la asignación de origen (tienda física o centro de distribución) y el número de guía con rastreo de entrega gestionado por el ticket de Logística.
                </p>
              </div>
            </div>

            <div className="p-5 border border-slate-200 rounded-lg bg-slate-50/50 space-y-3">
              <div className="flex justify-between items-center pb-2 border-b border-slate-200 text-sm">
                <span className="text-slate-500">Estado logístico:</span>
                <span className="font-semibold text-slate-800">{order.status}</span>
              </div>
              <div className="text-xs text-slate-400 italic">
                * Los eventos de entrega se sincronizan en tiempo real mediante el adaptador de LogiExpress.
              </div>
            </div>
          </div>
        )}

        {activeTab === 'incidencias' && (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-purple-50/60 border border-purple-100 flex items-start gap-3">
              <div>
                <h4 className="text-sm font-semibold text-purple-950">
                  Gestión de Incidencias y Devoluciones (Contenedor reservado)
                </h4>
                <p className="text-xs text-purple-800 mt-1">
                  Panel para registrar solicitudes de cambio, devolución o reembolso manteniendo la trazabilidad con la venta original.
                </p>
              </div>
            </div>

            <div className="p-5 border border-slate-200 rounded-lg bg-slate-50/50 text-center py-8">
              <p className="text-sm text-slate-600 font-medium">
                No hay incidencias registradas para esta orden.
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Las solicitudes de devolución quedan vinculadas automáticamente al número de factura y orden.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'notificaciones' && canViewNotificationHistory && (
          <NotificationHistoryCard key={order.id} orderId={order.id} />
        )}

        {activeTab === 'notificaciones' && !canViewNotificationHistory && (
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-amber-50/60 border border-amber-100 flex items-start gap-3">
              <div>
                <h4 className="text-sm font-semibold text-amber-950">
                  Canales de Comunicación y Notificaciones (Contenedor reservado)
                </h4>
                <p className="text-xs text-amber-800 mt-1">
                  Bitácora de confirmaciones y cambios de estado enviados por correo electrónico, SMS o notificaciones push desacopladas.
                </p>
              </div>
            </div>

            <div className="p-5 border border-slate-200 rounded-lg bg-slate-50/50 text-center py-8">
              <p className="text-sm text-slate-600 font-medium">
                Notificaciones enviadas automáticamente según el ciclo de la orden.
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Una interrupción en el proveedor de mensajería no afecta el estado de la orden en firme.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Support footer notice */}
      {isSupportView && (
        <div className="px-6 py-3 bg-slate-100 border-t border-slate-200 text-xs text-slate-500 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-500"></span>
            Vista de soporte técnico auditada (Modo sólo lectura)
          </span>
          <span className="italic">El personal de atención no puede alterar estados manualmente desde esta vista.</span>
        </div>
      )}
    </div>
  );
}
