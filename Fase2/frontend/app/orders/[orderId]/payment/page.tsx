'use client';

import { use } from 'react';
import { PaymentScreen } from '../../../features/payments';

interface PageProps {
  params: Promise<{ orderId: string }>;
}

export default function OrderPaymentPage({ params }: PageProps) {
  const { orderId } = use(params);

  return <PaymentScreen orderId={orderId} />;
}
