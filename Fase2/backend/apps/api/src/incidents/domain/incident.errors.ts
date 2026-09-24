import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

export class IncidentNotFoundError extends NotFoundException {
  constructor(identifier: string) {
    super(`Incidencia no encontrada con el identificador: ${identifier}`);
  }
}

export class OrderNotEligibleForIncidentError extends BadRequestException {
  constructor(status: string, message?: string) {
    super(
      message ??
        `La orden en estado "${status}" no es elegible para cambios, devoluciones o incidencias. Solo órdenes pagadas o confirmadas pueden registrar reclamos.`,
    );
  }
}

export class InvalidIncidentItemQuantityError extends BadRequestException {
  constructor(
    skuCode: string,
    requested: number,
    maxAllowed: number,
    message?: string,
  ) {
    super(
      message ??
        `La cantidad solicitada (${requested}) para el SKU "${skuCode}" supera la cantidad máxima disponible para devolución (${maxAllowed}).`,
    );
  }
}

export class DeliveryChangeNotAllowedAfterShippingError extends BadRequestException {
  constructor(status: string) {
    super(
      `No es posible modificar los datos de entrega porque la orden ya se encuentra en estado "${status}" (despachada o entregada al transportista).`,
    );
  }
}

export class InvalidIncidentStatusTransitionError extends BadRequestException {
  constructor(currentStatus: string, targetStatus: string) {
    super(
      `Transición de estado inválida: no se puede pasar la incidencia de "${currentStatus}" a "${targetStatus}".`,
    );
  }
}

export class DuplicateIncidentError extends ConflictException {
  constructor(message = 'Ya existe una solicitud activa de incidencia para esta orden.') {
    super(message);
  }
}
