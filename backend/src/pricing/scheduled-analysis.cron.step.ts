import type { CronConfig, Handlers } from 'motia';

export const config: CronConfig = {
  type: 'cron',
  name: 'ScheduledPricingAnalysis',
  description: 'Runs automatic price analysis for all products every hour',
  cron: '0 * * * *', // Every hour at minute 0
  emits: ['pricing.analysis.requested'],
  flows: ['dynamic-pricing'],
};

export const handler: Handlers['ScheduledPricingAnalysis'] = async (_, { emit, logger, traceId }) => {
  logger.info('Starting scheduled pricing analysis', { traceId });

  // Import firebase service dynamically to avoid circular dependencies
  const { getAllProducts } = await import('../services/firebase.service');
  
  try {
    // Get all active products
    const products = await getAllProducts();
    
    if (!products || products.length === 0) {
      logger.info('No products found for scheduled analysis', { traceId });
      return;
    }

    logger.info(`Found ${products.length} products for scheduled analysis`, { traceId });

    // Emit analysis request for each product
    // Using staggered timing to avoid overloading
    let processed = 0;
    
    for (const product of products) {
      // Only analyze active products
      if (product.isActive === false) {
        continue;
      }

      const requestId = `sched-${product.id}-${Date.now()}`;

      await emit({
        topic: 'pricing.analysis.requested',
        data: {
          productId: product.id,
          forceUpdate: false,
          requestId,
          timestamp: new Date().toISOString(),
          source: 'scheduled',
        },
      });

      processed++;
      
      logger.debug('Emitted analysis request for product', { 
        productId: product.id,
        requestId,
        traceId,
      });

      // Small delay between products to prevent overload
      if (processed % 10 === 0) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }

    logger.info('Scheduled pricing analysis completed', { 
      totalProducts: products.length,
      processedProducts: processed,
      traceId,
    });

  } catch (error: any) {
    logger.error('Scheduled pricing analysis failed', { 
      error: error.message,
      traceId,
    });
  }
};
