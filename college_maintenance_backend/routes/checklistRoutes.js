const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');
const { requireAuth } = require('../middleware/auth');

// GET /api/checklist/templates - List all templates with question count
async function getTemplates(req, res) {
  try {
    const [templates] = await pool.execute(`
      SELECT 
        t.template_id,
        t.equipment_type,
        t.template_name,
        t.status,
        t.created_at,
        COUNT(q.question_id) AS question_count
      FROM checklist_templates t
      LEFT JOIN checklist_questions q ON t.template_id = q.template_id
      GROUP BY t.template_id
      ORDER BY t.equipment_type ASC
    `);

    return res.json({ success: true, count: templates.length, templates });
  } catch (err) {
    console.error('[Get Templates Error]', err);
    return res.status(500).json({ success: false, error: 'Database error fetching checklist templates.' });
  }
}

// POST /api/checklist/templates - Create a new equipment type template
async function createTemplate(req, res) {
  try {
    const equipmentType = (req.body.equipment_type || '').trim();
    const templateName = (req.body.template_name || `${equipmentType} Checklist`).trim();

    if (!equipmentType) {
      return res.status(400).json({ success: false, error: 'Equipment type is required.' });
    }

    const [existing] = await pool.execute(
      `SELECT template_id FROM checklist_templates WHERE equipment_type = ? LIMIT 1`,
      [equipmentType]
    );
    if (existing.length > 0) {
      return res.status(409).json({ success: false, error: `Template for '${equipmentType}' already exists.` });
    }

    const [result] = await pool.execute(
      `INSERT INTO checklist_templates (equipment_type, template_name, status) VALUES (?, ?, 'active')`,
      [equipmentType, templateName]
    );

    return res.status(201).json({
      success: true,
      message: `Checklist template for '${equipmentType}' created successfully.`,
      template_id: result.insertId,
      equipment_type: equipmentType,
      template_name: templateName
    });
  } catch (err) {
    console.error('[Create Template Error]', err);
    return res.status(500).json({ success: false, error: 'Failed to create checklist template.' });
  }
}

// GET /api/checklist/questions?equipment_type=... OR ?template_id=...
async function getQuestions(req, res) {
  try {
    const equipmentType = req.query.equipment_type ? req.query.equipment_type.trim() : null;
    const templateId = req.query.template_id ? parseInt(req.query.template_id, 10) : null;

    let sql = `
      SELECT q.question_id, q.template_id, q.question_text, q.sort_order, q.is_required, t.equipment_type, t.template_name
      FROM checklist_questions q
      JOIN checklist_templates t ON q.template_id = t.template_id
    `;
    const params = [];

    if (templateId) {
      sql += ` WHERE q.template_id = ?`;
      params.push(templateId);
    } else if (equipmentType) {
      sql += ` WHERE t.equipment_type = ?`;
      params.push(equipmentType);
    }

    sql += ` ORDER BY q.sort_order ASC, q.question_id ASC`;

    const [questions] = await pool.execute(sql, params);
    return res.json({ success: true, count: questions.length, questions });
  } catch (err) {
    console.error('[Get Questions Error]', err);
    return res.status(500).json({ success: false, error: 'Database error fetching questions.' });
  }
}

// POST /api/checklist/questions - Add a new question to a template
async function addQuestion(req, res) {
  try {
    let templateId = req.body.template_id ? parseInt(req.body.template_id, 10) : null;
    const equipmentType = (req.body.equipment_type || '').trim();
    const questionText = (req.body.question_text || '').trim();
    const isRequired = req.body.is_required !== undefined ? (req.body.is_required ? 1 : 0) : 1;

    if (!questionText) {
      return res.status(400).json({ success: false, error: 'Question text is required.' });
    }

    if (!templateId && equipmentType) {
      const [t] = await pool.execute(`SELECT template_id FROM checklist_templates WHERE equipment_type = ? LIMIT 1`, [equipmentType]);
      if (t.length > 0) templateId = t[0].template_id;
    }

    if (!templateId) {
      return res.status(400).json({ success: false, error: 'Valid template_id or equipment_type is required.' });
    }

    const [maxOrder] = await pool.execute(`SELECT MAX(sort_order) AS max_o FROM checklist_questions WHERE template_id = ?`, [templateId]);
    const nextOrder = (parseInt(maxOrder[0].max_o || 0, 10)) + 1;

    const [result] = await pool.execute(
      `INSERT INTO checklist_questions (template_id, question_text, sort_order, is_required) VALUES (?, ?, ?, ?)`,
      [templateId, questionText, nextOrder, isRequired]
    );

    return res.status(201).json({
      success: true,
      message: 'Question added successfully.',
      question_id: result.insertId,
      template_id: templateId,
      question_text: questionText,
      sort_order: nextOrder,
      is_required: isRequired
    });
  } catch (err) {
    console.error('[Add Question Error]', err);
    return res.status(500).json({ success: false, error: 'Failed to add question.' });
  }
}

// PUT /api/checklist/questions/:id - Update question
async function updateQuestion(req, res) {
  try {
    const questionId = parseInt(req.params.id || req.body.question_id, 10);
    const questionText = (req.body.question_text || '').trim();
    const isRequired = req.body.is_required !== undefined ? (req.body.is_required ? 1 : 0) : null;
    const sortOrder = req.body.sort_order !== undefined ? parseInt(req.body.sort_order, 10) : null;

    if (!questionId) {
      return res.status(400).json({ success: false, error: 'Question ID is required.' });
    }

    const [chk] = await pool.execute(`SELECT * FROM checklist_questions WHERE question_id = ? LIMIT 1`, [questionId]);
    if (chk.length === 0) {
      return res.status(404).json({ success: false, error: 'Question not found.' });
    }
    const current = chk[0];

    const newText = questionText || current.question_text;
    const newReq = isRequired !== null ? isRequired : current.is_required;
    const newOrder = sortOrder !== null ? sortOrder : current.sort_order;

    await pool.execute(
      `UPDATE checklist_questions SET question_text = ?, is_required = ?, sort_order = ? WHERE question_id = ?`,
      [newText, newReq, newOrder, questionId]
    );

    return res.json({
      success: true,
      message: 'Question updated successfully.',
      question: { question_id: questionId, question_text: newText, is_required: newReq, sort_order: newOrder }
    });
  } catch (err) {
    console.error('[Update Question Error]', err);
    return res.status(500).json({ success: false, error: 'Failed to update question.' });
  }
}

// DELETE /api/checklist/questions/:id - Delete question
async function deleteQuestion(req, res) {
  try {
    const questionId = parseInt(req.params.id || req.body.question_id, 10);
    if (!questionId) {
      return res.status(400).json({ success: false, error: 'Question ID is required.' });
    }

    const [result] = await pool.execute(`DELETE FROM checklist_questions WHERE question_id = ?`, [questionId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, error: 'Question not found.' });
    }

    return res.json({ success: true, message: 'Question deleted successfully.' });
  } catch (err) {
    console.error('[Delete Question Error]', err);
    return res.status(500).json({ success: false, error: 'Failed to delete question.' });
  }
}

// POST /api/checklist/bulk-questions - Bulk add questions (auto-creating categories if needed)
async function bulkAddQuestions(req, res) {
  const items = Array.isArray(req.body.questions) ? req.body.questions : [];
  if (items.length === 0) {
    return res.status(400).json({ success: false, error: 'No questions provided.' });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    let addedCount = 0;
    const templateCache = {};

    for (const item of items) {
      const equipmentType = (item.equipment_type || '').trim();
      const questionText = (item.question_text || '').trim();
      const isRequired = String(item.is_required ?? '1').trim().toLowerCase();
      const reqVal = (isRequired === '0' || isRequired === 'false' || isRequired === 'no' || isRequired === 'optional') ? 0 : 1;

      if (!equipmentType || !questionText) continue;

      if (!templateCache[equipmentType]) {
        const [existing] = await connection.execute(
          `SELECT template_id FROM checklist_templates WHERE equipment_type = ? LIMIT 1`,
          [equipmentType]
        );
        if (existing.length > 0) {
          templateCache[equipmentType] = existing[0].template_id;
        } else {
          const [ins] = await connection.execute(
            `INSERT INTO checklist_templates (equipment_type, template_name) VALUES (?, ?)`,
            [equipmentType, `${equipmentType} Inspection Checklist`]
          );
          templateCache[equipmentType] = ins.insertId;
        }
      }

      const templateId = templateCache[equipmentType];
      const [maxRow] = await connection.execute(
        `SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM checklist_questions WHERE template_id = ?`,
        [templateId]
      );
      const nextOrder = (maxRow[0].max_order || 0) + 1;

      await connection.execute(
        `INSERT INTO checklist_questions (template_id, question_text, is_required, sort_order) VALUES (?, ?, ?, ?)`,
        [templateId, questionText, reqVal, nextOrder]
      );
      addedCount++;
    }

    await connection.commit();
    return res.json({
      success: true,
      message: `Successfully uploaded ${addedCount} inspection question(s)!`,
      added_count: addedCount,
    });
  } catch (err) {
    await connection.rollback();
    console.error('[Bulk Questions Error]', err);
    return res.status(500).json({ success: false, error: 'Bulk question upload failed: ' + err.message });
  } finally {
    connection.release();
  }
}

// Routes - Admin only for modifications, Agent/Admin for reads
router.get('/templates', requireAuth(), getTemplates);
router.post('/templates', requireAuth('admin'), createTemplate);

router.get('/questions', requireAuth(), getQuestions);
router.post('/questions', requireAuth('admin'), addQuestion);
router.post('/bulk-questions', requireAuth('admin'), bulkAddQuestions);
router.put('/questions/:id', requireAuth('admin'), updateQuestion);
router.delete('/questions/:id', requireAuth('admin'), deleteQuestion);

module.exports = router;
