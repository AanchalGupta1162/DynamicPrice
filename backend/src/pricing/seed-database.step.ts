import type { ApiRouteConfig, Handlers } from 'motia';
import { z } from 'zod';
import { db } from '../services/firebase.service';

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'SeedDatabase',
  description: 'Seeds the database with sample products and inventory for demo',
  path: '/seed',
  method: 'POST',
  emits: [],
  flows: ['dynamic-pricing'],
};

// Sample products for demo
const SAMPLE_PRODUCTS = [
  {
    id: 'prod-001',
    name: 'Premium Wireless Headphones',
    category: 'Electronics',
    description: 'High-quality noise-canceling wireless headphones',
    currentPrice: 149.99,
    basePrice: 149.99,
    costPrice: 75.00,
    minPrice: 99.99,
    maxPrice: 199.99,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 'prod-002',
    name: 'Smart Fitness Watch',
    category: 'Electronics',
    description: 'Advanced fitness tracking smartwatch',
    currentPrice: 249.99,
    basePrice: 249.99,
    costPrice: 120.00,
    minPrice: 179.99,
    maxPrice: 329.99,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 'prod-003',
    name: 'Organic Coffee Beans (1kg)',
    category: 'Food & Beverage',
    description: 'Premium organic fair-trade coffee beans',
    currentPrice: 24.99,
    basePrice: 24.99,
    costPrice: 12.00,
    minPrice: 18.99,
    maxPrice: 34.99,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 'prod-004',
    name: 'Ergonomic Office Chair',
    category: 'Furniture',
    description: 'Adjustable ergonomic chair with lumbar support',
    currentPrice: 399.99,
    basePrice: 399.99,
    costPrice: 180.00,
    minPrice: 299.99,
    maxPrice: 549.99,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 'prod-005',
    name: 'Portable Bluetooth Speaker',
    category: 'Electronics',
    description: 'Waterproof portable speaker with 20hr battery',
    currentPrice: 79.99,
    basePrice: 79.99,
    costPrice: 35.00,
    minPrice: 49.99,
    maxPrice: 109.99,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 'prod-006',
    name: 'Yoga Mat Premium',
    category: 'Sports',
    description: 'Non-slip eco-friendly yoga mat',
    currentPrice: 49.99,
    basePrice: 49.99,
    costPrice: 18.00,
    minPrice: 29.99,
    maxPrice: 69.99,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
];

// Sample inventory
const SAMPLE_INVENTORY = [
  { productId: 'prod-001', quantity: 45, reorderLevel: 20, lastRestocked: new Date() },
  { productId: 'prod-002', quantity: 12, reorderLevel: 15, lastRestocked: new Date() }, // Low stock
  { productId: 'prod-003', quantity: 230, reorderLevel: 50, lastRestocked: new Date() },
  { productId: 'prod-004', quantity: 8, reorderLevel: 10, lastRestocked: new Date() }, // Low stock
  { productId: 'prod-005', quantity: 85, reorderLevel: 30, lastRestocked: new Date() },
  { productId: 'prod-006', quantity: 150, reorderLevel: 40, lastRestocked: new Date() },
];

// Sample demand signals
const SAMPLE_DEMAND = [
  { productId: 'prod-001', score: 78, source: 'sales-trend', timestamp: new Date() },
  { productId: 'prod-002', score: 92, source: 'sales-trend', timestamp: new Date() }, // High demand
  { productId: 'prod-003', score: 55, source: 'sales-trend', timestamp: new Date() },
  { productId: 'prod-004', score: 45, source: 'sales-trend', timestamp: new Date() },
  { productId: 'prod-005', score: 68, source: 'sales-trend', timestamp: new Date() },
  { productId: 'prod-006', score: 82, source: 'sales-trend', timestamp: new Date() },
];

// Sample sales data (last 30 days)
function generateSalesData(productId: string, avgDaily: number) {
  const sales = [];
  for (let i = 0; i < 30; i++) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    // Add some variance
    const quantity = Math.max(0, Math.round(avgDaily + (Math.random() - 0.5) * avgDaily * 0.6));
    if (quantity > 0) {
      sales.push({
        productId,
        quantity,
        revenue: quantity * SAMPLE_PRODUCTS.find(p => p.id === productId)!.currentPrice,
        timestamp: date,
      });
    }
  }
  return sales;
}

export const handler: Handlers['SeedDatabase'] = async (req, { logger, traceId }) => {
  logger.info('Seeding database with sample data', { traceId });

  try {
    const batch = db.batch();

    // Seed products
    for (const product of SAMPLE_PRODUCTS) {
      const ref = db.collection('products').doc(product.id);
      batch.set(ref, product);
    }

    // Seed inventory
    for (const inv of SAMPLE_INVENTORY) {
      const ref = db.collection('inventory').doc(inv.productId);
      batch.set(ref, inv);
    }

    // Seed demand signals
    for (const demand of SAMPLE_DEMAND) {
      const ref = db.collection('demandSignals').doc();
      batch.set(ref, demand);
    }

    await batch.commit();

    // Seed sales data (separate batches due to size)
    const salesByProduct = [
      { productId: 'prod-001', avgDaily: 5 },
      { productId: 'prod-002', avgDaily: 8 },
      { productId: 'prod-003', avgDaily: 15 },
      { productId: 'prod-004', avgDaily: 2 },
      { productId: 'prod-005', avgDaily: 7 },
      { productId: 'prod-006', avgDaily: 10 },
    ];

    for (const { productId, avgDaily } of salesByProduct) {
      const sales = generateSalesData(productId, avgDaily);
      const salesBatch = db.batch();
      for (const sale of sales) {
        const ref = db.collection('salesData').doc();
        salesBatch.set(ref, sale);
      }
      await salesBatch.commit();
    }

    logger.info('Database seeded successfully', { 
      products: SAMPLE_PRODUCTS.length,
      traceId,
    });

    return {
      status: 200,
      body: {
        success: true,
        message: 'Database seeded successfully',
        data: {
          products: SAMPLE_PRODUCTS.length,
          inventoryRecords: SAMPLE_INVENTORY.length,
          demandSignals: SAMPLE_DEMAND.length,
        },
      },
    };

  } catch (error: any) {
    logger.error('Failed to seed database', { error: error.message, traceId });
    return {
      status: 500,
      body: {
        success: false,
        error: 'Failed to seed database: ' + error.message,
      },
    };
  }
};
