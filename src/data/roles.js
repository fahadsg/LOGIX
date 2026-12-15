import { seedMembers } from './seed.js'

export const ROLES = { admin: 'Admin', dispatcher: 'Dispatcher', customer: 'Customer' }

// What each role may do. The UI uses this to hide things; in Supabase mode RLS enforces it on the server.
const PERMS = {
  admin: ['shipments:all', 'shipments:dispatch', 'fleet', 'fleet:edit', 'warehouses', 'warehouses:edit', 'inventory', 'inventory:locations', 'orders', 'deliveries', 'map', 'customers', 'customers:edit', 'billing', 'billing:manage', 'settings', 'demo:reset'],
  dispatcher: ['shipments:all', 'shipments:dispatch', 'fleet', 'warehouses', 'inventory', 'orders', 'deliveries', 'map', 'customers'],
  customer: ['billing', 'orders', 'stock:own'],
}
export const can = (user, perm) => !!user && PERMS[user.role]?.includes(perm)

// Demo-mode accounts. In Supabase mode users live in auth.users + public.profiles.
export const DEMO_USERS = seedMembers
