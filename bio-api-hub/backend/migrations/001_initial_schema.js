exports.up = function(knex) {
  return knex.schema
    // Users table
    .createTable('users', function(table) {
      table.increments('id').primary();
      table.string('email', 255).notNullable().unique();
      table.string('password_hash', 255).notNullable();
      table.string('name', 255);
      table.specificType('roles', 'text[]').defaultTo('{}');
      table.string('api_key', 100);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      table.index('email');
    })
    // Identifier mappings table
    .createTable('identifier_mappings', function(table) {
      table.increments('id').primary();
      table.string('source_database', 50).notNullable();
      table.string('source_id', 200).notNullable();
      table.string('target_database', 50).notNullable();
      table.string('target_id', 200).notNullable();
      table.decimal('confidence_score', 3, 2);
      table.string('mapping_source', 100).comment('biothings, direct_api, manual');
      table.timestamp('last_validated').defaultTo(knex.fn.now());
      table.jsonb('metadata');
      table.timestamp('created_at').defaultTo(knex.fn.now());
      
      // Indexes
      table.index(['source_database', 'source_id'], 'idx_source');
      table.index(['target_database', 'target_id'], 'idx_target');
      table.index('created_at');
      table.index('confidence_score');
    })
    
    // Validation results table
    .createTable('validation_results', function(table) {
      table.increments('id').primary();
      table.integer('mapping_id').references('id').inTable('identifier_mappings').onDelete('CASCADE');
      table.string('validation_type', 50);
      table.enum('status', ['passed', 'failed', 'warning']);
      table.jsonb('details');
      table.timestamp('validated_at').defaultTo(knex.fn.now());
      
      // Indexes
      table.index('mapping_id');
      table.index('status');
      table.index('validated_at');
    })
    
    // Pipeline runs table
    .createTable('pipeline_runs', function(table) {
      table.increments('id').primary();
      table.string('pipeline_type', 50);
      table.enum('status', ['pending', 'running', 'completed', 'failed', 'cancelled']);
      table.integer('total_records');
      table.integer('processed_records').defaultTo(0);
      table.integer('failed_records').defaultTo(0);
      table.timestamp('started_at');
      table.timestamp('completed_at');
      table.jsonb('error_log');
      table.jsonb('configuration');
      table.string('created_by', 100);
      
      // Indexes
      table.index('status');
      table.index('pipeline_type');
      table.index('started_at');
    })
    
    // Cache entries table (for persistent cache)
    .createTable('cache_entries', function(table) {
      table.string('cache_key', 500).primary();
      table.jsonb('value');
      table.timestamp('expires_at');
      table.integer('hit_count').defaultTo(0);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('last_accessed_at');
      
      // Indexes
      table.index('expires_at');
      table.index('hit_count');
    })
    
    // Validation rules table
    .createTable('validation_rules', function(table) {
      table.increments('id').primary();
      table.string('name', 100).notNullable();
      table.text('description');
      table.string('rule_type', 50).notNullable();
      table.string('applies_to_database', 50);
      table.jsonb('rule_definition').notNullable();
      table.boolean('is_active').defaultTo(true);
      table.integer('priority').defaultTo(0);
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());
      
      // Indexes
      table.index('is_active');
      table.index('applies_to_database');
    })
    
    // API usage logs table
    .createTable('api_usage_logs', function(table) {
      table.increments('id').primary();
      table.integer('user_id').references('id').inTable('users').onDelete('SET NULL');
      table.string('api_key', 100);
      table.string('endpoint', 200);
      table.string('method', 10);
      table.integer('response_time_ms');
      table.integer('status_code');
      table.string('ip_address', 45);
      table.jsonb('request_params');
      table.timestamp('timestamp').defaultTo(knex.fn.now());
      
      // Indexes
      table.index('user_id');
      table.index('api_key');
      table.index('timestamp');
      table.index('endpoint');
    })
    
    // Database connection status table
    .createTable('database_status', function(table) {
      table.increments('id').primary();
      table.string('database_name', 50).notNullable();
      table.enum('status', ['online', 'offline', 'degraded']);
      table.integer('response_time_ms');
      table.jsonb('health_check_details');
      table.timestamp('last_checked').defaultTo(knex.fn.now());
      table.timestamp('last_online');
      table.integer('consecutive_failures').defaultTo(0);
      
      // Indexes
      table.unique('database_name');
      table.index('status');
    });
};

exports.down = function(knex) {
  return knex.schema
    .dropTableIfExists('database_status')
    .dropTableIfExists('api_usage_logs')
    .dropTableIfExists('validation_rules')
    .dropTableIfExists('cache_entries')
    .dropTableIfExists('pipeline_runs')
    .dropTableIfExists('validation_results')
    .dropTableIfExists('identifier_mappings')
    .dropTableIfExists('users');
}; 