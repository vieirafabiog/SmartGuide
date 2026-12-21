---
title: Complete User Guide
description: Full end-user documentation for Smart Guide LMS covering learners, authors, managers, and administrators.
---

# Complete User Guide — Smart Guide LMS

**Smart Guide** is a 100% self-hosted corporate Learning Management System (LMS) designed for desktop, mobile web, and native mobile apps (Android/iOS) with direct QR Code server connection.

---

## 1. For Learners

### My Learning
The **My learning** home screen consolidates:
- **Summary KPIs:** pending, overdue, completed trainings, and issued certificates.
- **Deadlines & pending:** priority list of mandatory and upcoming assignments.
- **Recent certificates:** direct access to your latest certificates.
- **Assignments table:** filter by *All*, *Mandatory*, *Overdue*, or *Completed* and click **Start** or **Continue**.

### Catalog & Global Search (`Ctrl+K`)
- Browse all available trainings in **Catalog**, filtering by category or title.
- Press **`Ctrl+K`** (or click **Search...** in the topbar) to search across both **training titles** and **step contents**.

### Learning Paths
- Open **Learning paths** to follow structured course sequences.
- When sequential order is enforced, each training unlocks automatically once the previous one is completed.

### Assessments & Verifiable Certificates
- Complete training steps and submit the assessment (multiple choice, true/false, or open-ended).
- Once the passing score is met, your **certificate is issued automatically**.
- Under **Certificates**, click **PDF** to download/print with QR Code or **Verify** to open the public `/verify/<CODE>` page.

---

## 2. For Authors & Instructors

### Creating & Editing Trainings
- Open **My courses** and click **New training** (starts safely as a Draft).
- Edit using three tabs:
  1. **Details:** title, rich description, cover image, categories, visibility, comments.
  2. **Steps:** add, reorder, and attach images, videos, and documents (PDF/DOCX/XLSX).
  3. **Assessment:** set passing score, max attempts, randomization, and build multiple choice, true/false, and open-ended questions.

### Exporting & Importing `.sg` Packages
- Click **Export .sg** in the editor to download a portable `.sg` training package (metadata, steps, and assessment).
- In **My courses**, click **Import .sg** to import a `.sg` package as a new draft training.

---

## 3. For Managers & Administrators

- **Overview & Employee Dossier (`Management > Overview`):** monitor active users, published trainings, certificates issued, pending quiz reviews, compliance rate by department, and open any employee's full **Dossier**.
- **Departments & Assignments:** organize teams under **Departments** and assign mandatory/optional trainings with due dates under **Assignments** (triggers automatic notifications).
- **Assessment Reviews & Questions:** grade open-ended quiz submissions in **Reviews** and answer learner questions in **Questions**.
- **Users & CSV Bulk Import:** manage **Admin**, **Manager**, **Creator**, and **Employee** roles, or bulk-import users via **Import CSV** (`name,email,role,groups,password`).
- **Settings, Certificates, Webhooks & Mobile QR:** customize branding, certificate signer/footer, HMAC-SHA256 webhooks, and display the direct Mobile App QR Code.

---

## 4. Fast Docker Deployment (Pre-Built Images)

```bash
cp .env.example .env
# Edit POSTGRES_PASSWORD, BETTER_AUTH_SECRET, and public URLs
docker compose -f docker-compose.ghcr.yml up -d
```
