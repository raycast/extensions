export type CouponNotificationState = {
  enabledAt: number;
  knownCourseIds: string[];
};

export type CouponCourse = {
  courseid: string;
  slug: string;
  title: string;
};

export async function checkForNewCoupons(
  state: CouponNotificationState | undefined,
  courses: readonly CouponCourse[],
  checkedAt: number,
  lookupCreatedAt: (slug: string) => Promise<string | null>,
): Promise<{ nextState: CouponNotificationState; newCourses: CouponCourse[] }> {
  const activeCourses = new Map<string, CouponCourse>();
  for (const course of courses) {
    if (course.courseid && course.slug && !activeCourses.has(course.courseid)) {
      activeCourses.set(course.courseid, course);
    }
  }

  if (!state) {
    return {
      nextState: { enabledAt: checkedAt, knownCourseIds: [...activeCourses.keys()] },
      newCourses: [],
    };
  }

  const knownCourseIds = new Set(state.knownCourseIds);
  const candidates = [...activeCourses.values()].filter((course) => !knownCourseIds.has(course.courseid));
  const newCourses: CouponCourse[] = [];

  for (let i = 0; i < candidates.length; i += 5) {
    const batch = candidates.slice(i, i + 5);
    const results = await Promise.all(
      batch.map(async (course) => {
        const createdAt = await lookupCreatedAt(course.slug);
        return { course, createdAt };
      }),
    );

    for (const { course, createdAt } of results) {
      if (createdAt === null) continue;
      const timestamp = Date.parse(createdAt);
      if (!Number.isFinite(timestamp)) continue;
      knownCourseIds.add(course.courseid);
      if (timestamp >= state.enabledAt) newCourses.push(course);
    }
  }

  return {
    nextState: { enabledAt: state.enabledAt, knownCourseIds: [...knownCourseIds] },
    newCourses,
  };
}
