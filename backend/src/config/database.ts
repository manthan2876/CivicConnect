import { Sequelize, type Options } from 'sequelize';
import dotenv from 'dotenv';

dotenv.config();

const connectionString = process.env.PG_CONNECTION_STRING?.trim();

function buildRemoteSslOptions(uri: string): Options['dialectOptions'] | undefined {
    try {
        const parsed = new URL(uri);
        const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
        const hasExplicitSsl = parsed.searchParams.has('ssl') || parsed.searchParams.has('sslmode');
        if (isLocalHost || hasExplicitSsl) return undefined;
        return { ssl: { require: true, rejectUnauthorized: false } };
    } catch {
        return undefined;
    }
}

function createSequelizeInstance(): Sequelize {
    if (!connectionString) {
        return new Sequelize(
            process.env.PG_DB || 'civicconnect',
            process.env.PG_USER || 'postgres',
            process.env.PG_PASSWORD || 'password',
            {
                host: process.env.PG_HOST || 'localhost',
                dialect: 'postgres',
                logging: false,
            }
        );
    }

    const dialectOptions = buildRemoteSslOptions(connectionString);
    return new Sequelize(connectionString, {
        dialect: 'postgres',
        logging: false,
        ...(dialectOptions ? { dialectOptions } : {}),
    });
}

// PostgreSQL Setup (Sequelize)
export const sequelize = createSequelizeInstance();
