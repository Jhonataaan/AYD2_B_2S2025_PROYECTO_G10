'use client';

import React from 'react';
import { LocationAvailabilitySlot as BaseLocationAvailabilitySlot } from '../../../ui/location-availability-slot';

interface LocationAvailabilitySlotProps {
  productId: string;
  selectedSkuId?: string;
  className?: string;
}

/**
 * Extension Slot for SGO2-8: Inventory and Location Availability.
 * Re-exports the standard boundary so inventory features integrate seamlessly.
 */
export function LocationAvailabilitySlot(props: LocationAvailabilitySlotProps) {
  return <BaseLocationAvailabilitySlot {...props} />;
}
