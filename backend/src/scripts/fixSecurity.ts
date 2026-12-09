import { sequelize } from '../config/db.js';
import { applyRowLevelSecurity } from '../config/rls.js';
import dotenv from 'dotenv';

dotenv.config();

const fixSecurityErrors = async () => {
    try {
        console.log('Applying Supabase Row Level Security policies...');
        await sequelize.authenticate();
        await applyRowLevelSecurity(sequelize);
        console.log('All Supabase RLS policies have been applied cleanly.');
        await sequelize.close();
        process.exit(0);
    } catch (error) {
        console.error('Failed to apply Supabase RLS policies:', error);
        process.exit(1);
    }
};

fixSecurityErrors();
