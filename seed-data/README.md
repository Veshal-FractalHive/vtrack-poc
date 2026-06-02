# Report test seed data

CSV templates for seeding quizzes, student attempts, and streaks so you can test weekly report generation.

**Run the seed:**
```bash
npm run seed:report-test
```

Then run reports for the week that contains your attempt dates (e.g. Dec 16–22, 2025):
```bash
npm run run:weekly-reports -- --start=2025-12-16 --end=2025-12-22
```

---

## quizzes.csv

| Column | Description |
|--------|-------------|
| mode | `Quick Quiz`, `Unit Test`, or `Practice Mode` |
| school | School name |
| curriculum | e.g. `CBSE` |
| grade | e.g. `10` |
| division | e.g. `A` |
| subject | e.g. `Mathematics`, `Science` |
| title | Quiz title (used to link attempts; must be unique in this file) |
| topic | Topic name |
| duration | Minutes (number) |
| academicYearFrom | Start date, e.g. `2025-04-01` |
| academicYearTo | End date, e.g. `2026-03-31` |

Avoid commas inside values.

---

## student_attempts.csv

| Column | Description |
|--------|-------------|
| quiz_title | Must match `title` in quizzes.csv |
| etherId | Student ID (e.g. `student-001`) |
| name | Student name |
| email | Student email |
| school, curriculum, grade, division | Same as quiz / student context |
| totalTimeSpent | Time in **seconds** (e.g. 900 = 15 min) |
| totalPoints | Score earned |
| maxPoints | Max score (e.g. 10 or 20) |
| submittedAt | **ISO date** when attempt was submitted; must fall inside the week you use for report (e.g. `2025-12-20T08:30:00.000Z`) |

Avoid commas inside values.

---

## student_streaks.csv

| Column | Description |
|--------|-------------|
| etherId, name, email, school, curriculum, grade, division | Same as in student_attempts |
| currentStreakCount | Current streak (days) |
| longestStreakCount | Longest streak (days) |

Avoid commas inside values.
