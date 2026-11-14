import { Request, Response } from 'express';
import { prisma } from '../config/db.js';
import { buildUserWhere, ensureUserExists, isValidUUID } from '../utils/queryHelper.js';
import { formatAssessmentStructure } from '../utils/serializers.js';

const COURSE_MINI_SELECT = {
  id: true,
  courseCode: true,
  courseName: true,
  color: true,
  credit: true,
  instructor: true,
} as const;

const fetchFormattedStructure = async (courseId: string, userId?: string) => {
  const structure = await prisma.courseAssessmentStructure.findFirst({
    where: buildUserWhere(userId, { courseId }),
    include: {
      course: { select: COURSE_MINI_SELECT },
      components: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] },
    },
  });
  return structure ? formatAssessmentStructure(structure) : null;
};

/**
 * GET /api/assessment-structures/:courseId
 * Returns the assessment structure for a course, or an empty template if none exists yet.
 */
export const getAssessmentStructure = async (req: Request, res: Response): Promise<void> => {
  try {
    const courseId = req.params.courseId as string;

    if (!courseId || !isValidUUID(courseId)) {
      res.status(400).json({ success: false, message: 'Invalid course ID format' });
      return;
    }

    const course = await prisma.course.findFirst({
      where: buildUserWhere(req.userId, { id: courseId }),
    });
    if (!course) {
      res.status(404).json({ success: false, message: 'Course not found or does not belong to you' });
      return;
    }

    const formatted = await fetchFormattedStructure(courseId, req.userId);
    if (!formatted) {
      res.status(200).json({
        success: true,
        data: {
          _id: null,
          id: null,
          userId: req.userId ?? null,
          courseId,
          semesterId: course.semesterId,
          components: [],
          createdAt: null,
          updatedAt: null,
        },
      });
      return;
    }

    res.status(200).json({ success: true, data: formatted });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to retrieve assessment structure';
    res.status(500).json({ success: false, message });
  }
};

/**
 * PUT /api/assessment-structures/:courseId
 * Full atomic upsert: replaces all assessment components for the course in one DB transaction.
 */
export const upsertAssessmentStructure = async (req: Request, res: Response): Promise<void> => {
  try {
    const courseId = req.params.courseId as string;

    if (!courseId || !isValidUUID(courseId)) {
      res.status(400).json({ success: false, message: 'Invalid course ID format' });
      return;
    }

    const course = await prisma.course.findFirst({
      where: buildUserWhere(req.userId, { id: courseId }),
    });
    if (!course) {
      res.status(404).json({ success: false, message: 'Course not found or does not belong to you' });
      return;
    }

    const { components } = req.body;
    if (!Array.isArray(components)) {
      res.status(400).json({ success: false, message: 'components must be an array' });
      return;
    }

    const sanitized: Array<{
      name: string;
      allocatedMarks: number;
      isOptional: boolean;
      order: number;
    }> = [];

    for (let i = 0; i < components.length; i++) {
      const comp = components[i];
      if (!comp?.name || typeof comp.name !== 'string' || !comp.name.trim()) {
        res.status(400).json({ success: false, message: `Component ${i + 1}: name is required` });
        return;
      }
      const marks = Number(comp.allocatedMarks);
      if (isNaN(marks) || marks < 0) {
        res.status(400).json({
          success: false,
          message: `Component ${i + 1}: allocatedMarks must be a non-negative number`,
        });
        return;
      }
      sanitized.push({
        name: comp.name.trim(),
        allocatedMarks: marks,
        isOptional: Boolean(comp.isOptional),
        order: typeof comp.order === 'number' ? comp.order : i,
      });
    }

    await ensureUserExists(req.userId, req.user);

    const saved = await prisma.$transaction(async (tx) => {
      const structure = await tx.courseAssessmentStructure.upsert({
        where: { courseId: course.id },
        update: {
          semesterId: course.semesterId,
        },
        create: {
          userId: req.userId ?? null,
          courseId: course.id,
          semesterId: course.semesterId,
        },
      });

      await tx.assessmentComponent.deleteMany({
        where: { structureId: structure.id },
      });

      if (sanitized.length > 0) {
        await tx.assessmentComponent.createMany({
          data: sanitized.map((c) => ({
            structureId: structure.id,
            name: c.name,
            allocatedMarks: c.allocatedMarks,
            isOptional: c.isOptional,
            order: c.order,
          })),
        });
      }

      return tx.courseAssessmentStructure.findUniqueOrThrow({
        where: { id: structure.id },
        include: {
          course: { select: COURSE_MINI_SELECT },
          components: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] },
        },
      });
    });

    res.status(200).json({
      success: true,
      message: 'Assessment structure saved successfully',
      data: formatAssessmentStructure(saved),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to save assessment structure';
    res.status(500).json({ success: false, message });
  }
};

/**
 * POST /api/assessment-structures/:courseId/components
 * Adds a single component to the course's assessment structure.
 */
export const addAssessmentComponent = async (req: Request, res: Response): Promise<void> => {
  try {
    const courseId = req.params.courseId as string;

    if (!courseId || !isValidUUID(courseId)) {
      res.status(400).json({ success: false, message: 'Invalid course ID format' });
      return;
    }

    const course = await prisma.course.findFirst({
      where: buildUserWhere(req.userId, { id: courseId }),
    });
    if (!course) {
      res.status(404).json({ success: false, message: 'Course not found or does not belong to you' });
      return;
    }

    const { name, allocatedMarks, isOptional, order } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ success: false, message: 'Component name is required' });
      return;
    }
    const marks = Number(allocatedMarks);
    if (isNaN(marks) || marks < 0) {
      res.status(400).json({ success: false, message: 'allocatedMarks must be a non-negative number' });
      return;
    }

    await ensureUserExists(req.userId, req.user);

    const updated = await prisma.$transaction(async (tx) => {
      const structure = await tx.courseAssessmentStructure.upsert({
        where: { courseId: course.id },
        update: {},
        create: {
          userId: req.userId ?? null,
          courseId: course.id,
          semesterId: course.semesterId,
        },
      });

      await tx.assessmentComponent.create({
        data: {
          structureId: structure.id,
          name: name.trim(),
          allocatedMarks: marks,
          isOptional: Boolean(isOptional),
          order: typeof order === 'number' ? order : 0,
        },
      });

      return tx.courseAssessmentStructure.findUniqueOrThrow({
        where: { id: structure.id },
        include: {
          course: { select: COURSE_MINI_SELECT },
          components: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] },
        },
      });
    });

    res.status(201).json({
      success: true,
      message: 'Assessment component added successfully',
      data: formatAssessmentStructure(updated),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to add assessment component';
    res.status(500).json({ success: false, message });
  }
};

/**
 * PATCH /api/assessment-structures/:courseId/components/:componentId
 * Updates a single component belonging to the user's course assessment structure.
 */
export const updateAssessmentComponent = async (req: Request, res: Response): Promise<void> => {
  try {
    const courseId = req.params.courseId as string;
    const componentId = req.params.componentId as string;

    if (!courseId || !isValidUUID(courseId)) {
      res.status(400).json({ success: false, message: 'Invalid course ID format' });
      return;
    }
    if (!componentId || !isValidUUID(componentId)) {
      res.status(400).json({ success: false, message: 'Invalid component ID format' });
      return;
    }

    const course = await prisma.course.findFirst({
      where: buildUserWhere(req.userId, { id: courseId }),
    });
    if (!course) {
      res.status(404).json({ success: false, message: 'Course not found or does not belong to you' });
      return;
    }

    const { name, allocatedMarks, isOptional, order } = req.body;
    const updateData: Record<string, unknown> = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        res.status(400).json({ success: false, message: 'Component name cannot be empty' });
        return;
      }
      updateData.name = name.trim();
    }
    if (allocatedMarks !== undefined) {
      const marks = Number(allocatedMarks);
      if (isNaN(marks) || marks < 0) {
        res.status(400).json({ success: false, message: 'allocatedMarks must be a non-negative number' });
        return;
      }
      updateData.allocatedMarks = marks;
    }
    if (isOptional !== undefined) updateData.isOptional = Boolean(isOptional);
    if (order !== undefined) updateData.order = Number(order);

    if (Object.keys(updateData).length === 0) {
      res.status(400).json({ success: false, message: 'No valid fields to update' });
      return;
    }

    const structure = await prisma.courseAssessmentStructure.findFirst({
      where: buildUserWhere(req.userId, { courseId }),
    });
    if (!structure) {
      res.status(404).json({ success: false, message: 'Assessment structure or component not found' });
      return;
    }

    const existingComponent = await prisma.assessmentComponent.findFirst({
      where: { id: componentId, structureId: structure.id },
    });
    if (!existingComponent) {
      res.status(404).json({ success: false, message: 'Assessment structure or component not found' });
      return;
    }

    await prisma.assessmentComponent.update({
      where: { id: componentId },
      data: updateData,
    });

    const formatted = await fetchFormattedStructure(courseId, req.userId);
    res.status(200).json({
      success: true,
      message: 'Assessment component updated successfully',
      data: formatted,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update assessment component';
    res.status(500).json({ success: false, message });
  }
};

/**
 * DELETE /api/assessment-structures/:courseId/components/:componentId
 * Deletes a single component belonging to the user's course assessment structure.
 */
export const deleteAssessmentComponent = async (req: Request, res: Response): Promise<void> => {
  try {
    const courseId = req.params.courseId as string;
    const componentId = req.params.componentId as string;

    if (!courseId || !isValidUUID(courseId)) {
      res.status(400).json({ success: false, message: 'Invalid course ID format' });
      return;
    }
    if (!componentId || !isValidUUID(componentId)) {
      res.status(400).json({ success: false, message: 'Invalid component ID format' });
      return;
    }

    const course = await prisma.course.findFirst({
      where: buildUserWhere(req.userId, { id: courseId }),
    });
    if (!course) {
      res.status(404).json({ success: false, message: 'Course not found or does not belong to you' });
      return;
    }

    const structure = await prisma.courseAssessmentStructure.findFirst({
      where: buildUserWhere(req.userId, { courseId }),
    });
    if (!structure) {
      res.status(404).json({ success: false, message: 'Assessment structure not found' });
      return;
    }

    const existingComponent = await prisma.assessmentComponent.findFirst({
      where: { id: componentId, structureId: structure.id },
    });
    if (!existingComponent) {
      res.status(404).json({ success: false, message: 'Assessment component not found' });
      return;
    }

    await prisma.assessmentComponent.delete({
      where: { id: componentId },
    });

    const formatted = await fetchFormattedStructure(courseId, req.userId);
    res.status(200).json({
      success: true,
      message: 'Assessment component deleted successfully',
      data: formatted,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete assessment component';
    res.status(500).json({ success: false, message });
  }
};
