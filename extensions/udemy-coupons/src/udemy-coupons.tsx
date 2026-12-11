import { useState } from "react";
import type { CourseSummary } from "./types";
import { useFavorites } from "./favorites";
import { CourseGrid } from "./CourseGrid";
import { CourseDetail } from "./CourseDetail";
import { NotificationAction, useCouponNotifications } from "./NotificationAction";

export default function Command() {
  const [selectedCourse, setSelectedCourse] = useState<CourseSummary | null>(null);
  const { favorites, toggleFavorite } = useFavorites();
  const { enabled, toggle } = useCouponNotifications();
  const notificationAction = enabled === undefined ? null : <NotificationAction enabled={enabled} onToggle={toggle} />;

  if (selectedCourse) {
    return (
      <CourseDetail
        course={selectedCourse}
        isFavorite={favorites.includes(selectedCourse.slug)}
        onToggleFavorite={toggleFavorite}
        onBack={() => setSelectedCourse(null)}
        notificationAction={notificationAction}
      />
    );
  }

  return (
    <CourseGrid
      favorites={favorites}
      isFavorite={(slug) => favorites.includes(slug)}
      onToggleFavorite={toggleFavorite}
      onSelect={setSelectedCourse}
      notificationAction={notificationAction}
    />
  );
}
