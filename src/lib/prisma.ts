import { PrismaClient } from '@prisma/client';

const globalForPrisma = global as unknown as { prisma: PrismaClient };

function createPrismaClient(): PrismaClient {
  const baseClient = new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

  return baseClient.$extends({
    query: {
      $allModels: {
        async $allOperations({ operation, model, args, query }) {
          try {
            return await query(args);
          } catch (error: any) {
            const msg = error?.message || '';
            if (
              msg.includes('Server has closed the connection') ||
              msg.includes('Connection pool timeout') ||
              msg.includes('Connection closed') ||
              msg.includes("Can't reach database server")
            ) {
              console.warn(`[Prisma] Connection dropped by pooler. Retrying ${String(model)}.${operation}...`);
              return await query(args);
            }
            throw error;
          }
        },
      },
    },
  }) as unknown as PrismaClient;
}

const cachedPrisma = globalForPrisma.prisma;
const hasNeedItemModel =
  cachedPrisma &&
  typeof (cachedPrisma as unknown as { needItem?: unknown }).needItem !== 'undefined';

export const prisma = hasNeedItemModel ? cachedPrisma : createPrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export default prisma;
