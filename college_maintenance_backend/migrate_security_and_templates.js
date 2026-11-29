const { pool } = require('./config/db');

async function migrate() {
  console.log('Running database schema migration for security violations & equipment categories...');

  // 1. Alter agents table
  try {
    await pool.execute(`
      ALTER TABLE agents 
      MODIFY COLUMN status ENUM('active', 'inactive', 'blocked') NOT NULL DEFAULT 'active'
    `);
    console.log('✓ Updated agents status enum to include blocked');
  } catch (e) {
    console.log('Status enum note:', e.message);
  }

  const agentCols = [
    { name: 'violation_count', sql: 'ADD COLUMN violation_count INT NOT NULL DEFAULT 0' },
    { name: 'blocked_at', sql: 'ADD COLUMN blocked_at DATETIME NULL' },
    { name: 'block_reason', sql: 'ADD COLUMN block_reason VARCHAR(255) NULL' },
  ];

  for (const col of agentCols) {
    try {
      await pool.execute(`ALTER TABLE agents ${col.sql}`);
      console.log(`✓ Added agents.${col.name}`);
    } catch (e) {
      if (!e.message.includes('Duplicate column')) {
        console.log(`Column ${col.name} note:`, e.message);
      }
    }
  }

  // 2. Create security_violations table
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS security_violations (
      violation_id INT AUTO_INCREMENT PRIMARY KEY,
      agent_id VARCHAR(50) NOT NULL,
      system_id VARCHAR(50) NULL,
      violation_type VARCHAR(50) NOT NULL,
      details TEXT NULL,
      agent_latitude DECIMAL(10, 8) NULL,
      agent_longitude DECIMAL(11, 8) NULL,
      is_mocked TINYINT(1) DEFAULT 0,
      strike_number INT NOT NULL,
      account_blocked TINYINT(1) DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_agent_viol (agent_id),
      INDEX idx_created_at (created_at)
    )
  `);
  console.log('✓ Created security_violations table');

  // 3. Seed checklist templates for all categories
  const categories = [
    {
      equipment_type: 'Air Conditioner (AC)',
      template_name: 'Air Conditioner (AC) Inspection Checklist',
      questions: [
        { text: 'Is the AC unit turning ON and cooling effectively?', req: 1 },
        { text: 'Are the air intake filters clean and free of heavy dust?', req: 1 },
        { text: 'Is the outdoor condenser fan and compressor noise normal?', req: 1 },
        { text: 'Is water draining properly with no indoor leakage or dripping?', req: 1 },
        { text: 'Is the remote control / thermostat temperature sensor working?', req: 1 },
        { text: 'Are electrical cords, MCB, and plugs undamaged and securely connected?', req: 1 },
      ]
    },
    {
      equipment_type: 'CPU Tower',
      template_name: 'CPU Tower Hardware & System Checklist',
      questions: [
        { text: 'Does the CPU power ON smoothly without beep error codes?', req: 1 },
        { text: 'Are internal cooling fans (CPU & SMPS) spinning quietly?', req: 1 },
        { text: 'Are front/rear USB ports and audio jacks physically intact?', req: 1 },
        { text: 'Is RAM and hard drive/SSD recognized at full capacity?', req: 1 },
        { text: 'Is internal cabinet free of excessive dust accumulation?', req: 1 },
        { text: 'Does the operating system boot up without crash or blue-screen?', req: 1 },
      ]
    },
    {
      equipment_type: 'Monitor',
      template_name: 'Monitor & Display Unit Checklist',
      questions: [
        { text: 'Does the monitor power ON and display an active video signal?', req: 1 },
        { text: 'Is the display panel free of dead pixels, cracks, or discoloration?', req: 1 },
        { text: 'Is the screen display free of flickering or backlight bleeding?', req: 1 },
        { text: 'Are HDMI/VGA/DisplayPort cables firmly connected and undamaged?', req: 1 },
        { text: 'Are the physical monitor buttons (Power, Menu, Brightness) responsive?', req: 0 },
      ]
    },
    {
      equipment_type: 'Keyboard & Mouse',
      template_name: 'Keyboard & Mouse Peripherals Checklist',
      questions: [
        { text: 'Are all keyboard keys responding smoothly without sticking or missing caps?', req: 1 },
        { text: 'Does the mouse track smoothly on desk surfaces (laser/optical sensor)?', req: 1 },
        { text: 'Are left, right, and scroll wheel mouse clicks registering correctly?', req: 1 },
        { text: 'Are USB connecting cables free of cuts, bending, or exposed wires?', req: 1 },
      ]
    },
    {
      equipment_type: 'Printer / Scanner',
      template_name: 'Printer & Scanner Maintenance Checklist',
      questions: [
        { text: 'Does the printer power ON and complete initialization self-test?', req: 1 },
        { text: 'Is toner/ink cartridge level sufficient for operations?', req: 1 },
        { text: 'Are paper feed rollers clean and free of paper jams?', req: 1 },
        { text: 'Does test print page print with sharp text and no black streaks/spots?', req: 1 },
        { text: 'Is flatbed scanner glass clean and free of scratches?', req: 0 },
        { text: 'Is USB/Network Ethernet cable connected and online?', req: 1 },
      ]
    },
    {
      equipment_type: 'Projector',
      template_name: 'Classroom & Lab Projector Checklist',
      questions: [
        { text: 'Does the projector lamp/laser turn ON with clear brightness?', req: 1 },
        { text: 'Is projected image focused and properly aligned to screen?', req: 1 },
        { text: 'Are air ventilation filters clean and cooling fans operating quietly?', req: 1 },
        { text: 'Are HDMI / wireless presentation connections working properly?', req: 1 },
        { text: 'Is the projector securely mounted to ceiling/table stand?', req: 1 },
      ]
    },
    {
      equipment_type: 'Network Switch / Router',
      template_name: 'Rack Network Switch & Router Checklist',
      questions: [
        { text: 'Are power indicator and system status LEDs solid green?', req: 1 },
        { text: 'Are all connected Ethernet port activity link lights blinking normally?', req: 1 },
        { text: 'Are rack patch cables neatly routed and properly seated in RJ45 ports?', req: 1 },
        { text: 'Are cooling exhaust fans running and intake vents unobstructed?', req: 1 },
      ]
    }
  ];

  for (const cat of categories) {
    const [existing] = await pool.execute(
      `SELECT template_id FROM checklist_templates WHERE equipment_type = ? LIMIT 1`,
      [cat.equipment_type]
    );

    let templateId;
    if (existing.length === 0) {
      const [insertRes] = await pool.execute(
        `INSERT INTO checklist_templates (equipment_type, template_name, status) VALUES (?, ?, 'active')`,
        [cat.equipment_type, cat.template_name]
      );
      templateId = insertRes.insertId;
      console.log(`✓ Created template '${cat.template_name}' (ID: ${templateId})`);
    } else {
      templateId = existing[0].template_id;
    }

    // Insert questions
    let order = 1;
    for (const q of cat.questions) {
      const [qExist] = await pool.execute(
        `SELECT question_id FROM checklist_questions WHERE template_id = ? AND question_text = ? LIMIT 1`,
        [templateId, q.text]
      );
      if (qExist.length === 0) {
        await pool.execute(
          `INSERT INTO checklist_questions (template_id, question_text, sort_order, is_required) VALUES (?, ?, ?, ?)`,
          [templateId, q.text, order, q.req]
        );
      }
      order++;
    }
    console.log(`✓ Questions seeded for ${cat.equipment_type}`);
  }

  console.log('Migration complete!');
  process.exit(0);
}

migrate().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
