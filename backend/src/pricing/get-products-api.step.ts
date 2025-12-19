import type { ApiRouteConfig, Handlers } from 'motia';
import { z } from 'zod';
import { getAllProducts, getAllInventory, getDashboardData } from '../services/firebase.service';

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'GetProductsAPI',
  description: 'Get all products with current pricing and inventory data',
  path: '/products',
  method: 'GET',
  emits: [],
  flows: ['dynamic-pricing'],
  responseSchema: {
    200: z.object({
      products: z.array(z.object({
        id: z.string(),
        name: z.string(),
        description: z.string(),
        category: z.string(),
        currentPrice: z.number(),
        basePrice: z.number(),
        inventory: z.number(),
        lowStock: z.boolean(),
      })),
      summary: z.object({
        totalProducts: z.number(),
        lowStockCount: z.number(),
        avgPriceChange24h: z.number(),
      }),
    }),
    500: z.object({
      error: z.string(),
    }),
  },
};

export const handler: Handlers['GetProductsAPI'] = async (req, { logger, traceId }) => {
  logger.info('Getting all products', { traceId });

  try {
    const dashboardData = await getDashboardData();
    
    const products = dashboardData.products.map(product => {
      const inventory = dashboardData.inventoryMap.get(product.id);
      const quantity = inventory?.quantity || 0;
      const reorderLevel = inventory?.reorderLevel || 10;
      
      return {
        id: product.id,
        name: product.name,
        description: product.description || '',
        category: product.category || 'general',
        currentPrice: product.currentPrice,
        basePrice: product.basePrice,
        inventory: quantity,
        lowStock: quantity <= reorderLevel,
      };
    });

    logger.info('Products retrieved', { 
      count: products.length, 
      traceId,
    });

    return {
      status: 200,
      body: {
        products,
        summary: {
          totalProducts: dashboardData.totalProducts,
          lowStockCount: dashboardData.lowStockCount,
          avgPriceChange24h: dashboardData.avgPriceChange24h,
        },
      },
    };
  } catch (error: any) {
    logger.error('Failed to get products', { 
      error: error.message,
      traceId,
    });

    return {
      status: 500,
      body: {
        error: `Failed to get products: ${error.message}`,
      },
    };
  }
};
