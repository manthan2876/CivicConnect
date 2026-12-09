import { sequelize } from '../config/db.js';
import { applyRowLevelSecurity } from '../config/rls.js';

async function applyRLS() {
    try {
        console.log('Connecting to database...');
        await sequelize.authenticate();

        console.log('Applying Row Level Security (RLS) policies...');
        await applyRowLevelSecurity(sequelize);

        console.log('RLS policies successfully applied to all application tables.');
        await sequelize.close();
        process.exit(0);
    } catch (error) {
        console.error('Error applying RLS policies:', error);
        process.exit(1);
    }
}

applyRLS();
