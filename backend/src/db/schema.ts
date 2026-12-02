import { pgTable, pgEnum, uuid, varchar, text, timestamp, boolean, index, uniqueIndex, integer, jsonb } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
export const channel = pgEnum("channel", ["whatsapp_txt","texto_pegado","manual"]);
export const requestType = pgEnum("request_type", ["ti","asistencia","operaciones","infraestructura","seguridad","otros"]);
export const incidentStatus = pgEnum("incident_status", ["pendiente","en_atencion","resuelto","cerrado","descartado"]);
export const messageType = pgEnum("message_type", ["reporte","respuesta","seguimiento","confirmacion","otro"]);
export const profileRole = pgEnum("profile_role", ["admin","tecnico","consulta"]);
/** Tipo de solicitante de una incidencia; complementa el catálogo docente. */
export const requesterKindEnum = pgEnum("requester_kind", ["docente","estudiante","otra_area","ti","desconocido"]);
/** Origen formal del registro, independiente del canal de entrada. */
export const incidentOriginEnum = pgEnum("incident_origin", ["importacion","manual","api"]);
/** Hitos de tiempo para trazabilidad y métricas de atención. */
export const incidentTimeEventTypeEnum = pgEnum("incident_time_event_type", [
 "creacion","asignacion","inicio","pausa","reanudacion","resolucion","cierre","reapertura","nota"
]);
export const profiles = pgTable("profiles", {
 id:uuid("id").defaultRandom().primaryKey(), authUserId:varchar("auth_user_id",{length:180}).unique(),
 fullName:varchar("full_name",{length:180}).notNull(), email:varchar("email",{length:254}).notNull().unique(),
 passwordHash:varchar("password_hash",{length:255}),
 role:profileRole("role").notNull().default("tecnico"), active:boolean("active").notNull().default(true),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull(), updatedAt:timestamp("updated_at",{withTimezone:true}).defaultNow().notNull()
});

/** Sesiones opacas: sólo se guarda el hash del token, nunca el token en claro. */
export const sessions = pgTable("user_sessions", {
 tokenHash:varchar("token_hash",{length:64}).primaryKey(),
 profileId:uuid("profile_id").notNull().references(()=>profiles.id,{onDelete:"cascade"}),
 csrfToken:varchar("csrf_token",{length:64}).notNull(),
 expiresAt:timestamp("expires_at",{withTimezone:true}).notNull(),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()
},t=>({profileIdx:index("user_sessions_profile_idx").on(t.profileId)}));

export const settings = pgTable("app_settings", {
 key:varchar("key",{length:64}).primaryKey(), value:text("value").notNull(),
 updatedAt:timestamp("updated_at",{withTimezone:true}).defaultNow().notNull()
});

/** Catálogo configurable de personal que responde institucionalmente por WhatsApp. */
export const staffDirectory = pgTable("staff_directory", {
 id:uuid("id").defaultRandom().primaryKey(), fullName:varchar("full_name",{length:180}).notNull(),
 normalizedName:varchar("normalized_name",{length:180}).notNull().unique(),
 active:boolean("active").notNull().default(true), createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()
});

export const auditLogs = pgTable("audit_logs", {
 id:uuid("id").defaultRandom().primaryKey(), actorId:uuid("actor_id").references(()=>profiles.id,{onDelete:"set null"}),
 action:varchar("action",{length:80}).notNull(), entity:varchar("entity",{length:80}).notNull(),
 entityId:varchar("entity_id",{length:180}), details:jsonb("details"), ipHash:varchar("ip_hash",{length:64}),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()
},t=>({createdIdx:index("audit_logs_created_idx").on(t.createdAt),actorIdx:index("audit_logs_actor_idx").on(t.actorId)}));

export const teachers = pgTable("teachers", {
 id:uuid("id").defaultRandom().primaryKey(), fullName:varchar("full_name",{length:180}).notNull(),
 normalizedName:varchar("normalized_name",{length:180}).notNull(), email:varchar("email",{length:254}),
 active:boolean("active").notNull().default(true), createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()
},t=>({nameIdx:index("teachers_name_idx").on(t.normalizedName),emailIdx:index("teachers_email_idx").on(t.email)}));
export const teacherAliases = pgTable("teacher_aliases", {
 id:uuid("id").defaultRandom().primaryKey(), teacherId:uuid("teacher_id").notNull().references(()=>teachers.id,{onDelete:"cascade"}),
 alias:varchar("alias",{length:180}).notNull(), normalizedAlias:varchar("normalized_alias",{length:180}).notNull().unique(),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()
},t=>({teacherIdx:index("teacher_aliases_teacher_idx").on(t.teacherId)}));
export const teacherPhones = pgTable("teacher_phones", {
 id:uuid("id").defaultRandom().primaryKey(), teacherId:uuid("teacher_id").notNull().references(()=>teachers.id,{onDelete:"cascade"}),
 originalNumber:varchar("original_number",{length:40}).notNull(), normalizedNumber:varchar("normalized_number",{length:16}).notNull(),
 isPrimary:boolean("is_primary").notNull().default(false), active:boolean("active").notNull().default(true),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull(),
 updatedAt:timestamp("updated_at",{withTimezone:true}).defaultNow().notNull()
},t=>({
 teacherIdx:index("teacher_phones_teacher_idx").on(t.teacherId),
 activePhoneUnique:uniqueIndex("teacher_phones_active_number_uq").on(t.normalizedNumber).where(sql`${t.active} = true`),
 activePrimaryUnique:uniqueIndex("teacher_phones_active_primary_uq").on(t.teacherId).where(sql`${t.active} = true AND ${t.isPrimary} = true`),
}));
/** Catálogo de estudiantes; independiente de docentes para reportes y vínculos. */
export const students = pgTable("students", {
 id:uuid("id").defaultRandom().primaryKey(), fullName:varchar("full_name",{length:180}).notNull(),
 normalizedName:varchar("normalized_name",{length:180}).notNull(), email:varchar("email",{length:254}),
 code:varchar("code",{length:40}), active:boolean("active").notNull().default(true),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull(),
 updatedAt:timestamp("updated_at",{withTimezone:true}).defaultNow().notNull()
},t=>({
 nameIdx:index("students_name_idx").on(t.normalizedName),
 emailIdx:index("students_email_idx").on(t.email),
 codeUnique:uniqueIndex("students_code_uq").on(t.code),
 activeIdx:index("students_active_idx").on(t.active),
}));
export const categories = pgTable("categories", {
 id:uuid("id").defaultRandom().primaryKey(), name:varchar("name",{length:120}).notNull().unique(),
 group:requestType("group").notNull().default("otros"), description:text("description"),
 keywords:text("keywords").array().notNull().default([]), active:boolean("active").notNull().default(true),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()
});
export const imports = pgTable("chat_imports", {
 id:uuid("id").defaultRandom().primaryKey(), sourceName:varchar("source_name",{length:255}),
 channel:channel("channel").notNull(), contentHash:varchar("content_hash",{length:64}).notNull(),
 totalMessages:integer("total_messages").notNull().default(0), candidateCount:integer("candidate_count").notNull().default(0),
 duplicatesOmitted:integer("duplicates_omitted").notNull().default(0), rejectedCount:integer("rejected_count").notNull().default(0),
 importedAt:timestamp("imported_at",{withTimezone:true}).defaultNow().notNull(),
 importedBy:uuid("imported_by").references(()=>profiles.id,{onDelete:"set null"})
},t=>({hashUnique:uniqueIndex("chat_imports_hash_uq").on(t.contentHash)}));
export const incidents = pgTable("incidents", {
 id:uuid("id").defaultRandom().primaryKey(), incidentDate:timestamp("incident_date",{withTimezone:true}).notNull(),
 incidentTime:varchar("incident_time",{length:5}).notNull(), requesterName:varchar("requester_name",{length:180}).notNull(),
 teacherId:uuid("teacher_id").references(()=>teachers.id,{onDelete:"set null"}), originalMessage:text("original_message").notNull(),
 categoryId:uuid("category_id").references(()=>categories.id,{onDelete:"set null"}),
 categoryLabel:varchar("category_label",{length:120}).notNull(), requestType:requestType("request_type").notNull().default("otros"),
 status:incidentStatus("status").notNull().default("pendiente"), contextualization:text("contextualization"),
 channel:channel("channel").notNull(), importId:uuid("import_id").references(()=>imports.id,{onDelete:"set null"}),
 assignedTo:uuid("assigned_to").references(()=>profiles.id,{onDelete:"set null"}),
 resolvedAt:timestamp("resolved_at",{withTimezone:true}), createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull(),
 updatedAt:timestamp("updated_at",{withTimezone:true}).defaultNow().notNull(),
 messageHash:varchar("message_hash",{length:64}), normalizedMessage:text("normalized_message"),
 conversationKey:varchar("conversation_key",{length:255}), confidenceLevel:varchar("confidence_level",{length:10}),
 confidenceExplanation:text("confidence_explanation"), suggestedStatus:varchar("suggested_status",{length:30}),
 solution:text("solution"), teacherMatch:jsonb("teacher_match"),
 messagePosition:integer("message_position"),
 requesterKind:requesterKindEnum("requester_kind"), origin:incidentOriginEnum("origin").notNull().default("importacion"),
 firstResponseAt:timestamp("first_response_at",{withTimezone:true}),
 attentionStartedAt:timestamp("attention_started_at",{withTimezone:true}),
 closedAt:timestamp("closed_at",{withTimezone:true})
},t=>({dateIdx:index("incidents_date_idx").on(t.incidentDate),teacherIdx:index("incidents_teacher_idx").on(t.teacherId),categoryIdx:index("incidents_category_idx").on(t.categoryId),statusIdx:index("incidents_status_idx").on(t.status),importIdx:index("incidents_import_idx").on(t.importId),messageHashUnique:uniqueIndex("incidents_message_hash_uq").on(t.messageHash),normalizedIdx:index("incidents_normalized_message_idx").on(t.normalizedMessage),requesterIdx:index("incidents_requester_idx").on(t.requesterName),assignedIdx:index("incidents_assigned_idx").on(t.assignedTo),statusDateIdx:index("incidents_status_date_idx").on(t.status,t.incidentDate),requestTypeDateIdx:index("incidents_request_type_date_idx").on(t.requestType,t.incidentDate),resolvedIdx:index("incidents_resolved_idx").on(t.resolvedAt)}));
export const incidentMessages = pgTable("incident_messages", {
 id:uuid("id").defaultRandom().primaryKey(), incidentId:uuid("incident_id").notNull().references(()=>incidents.id,{onDelete:"cascade"}),
 senderName:varchar("sender_name",{length:180}).notNull(), messageText:text("message_text").notNull(),
 messageDate:timestamp("message_date",{withTimezone:true}).notNull(), messageTime:varchar("message_time",{length:5}).notNull(),
 type:messageType("type").notNull().default("otro"), contentHash:varchar("content_hash",{length:64}),
 isStaff:boolean("is_staff").notNull().default(false), position:integer("position"),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()
},t=>({incidentIdx:index("incident_messages_incident_idx").on(t.incidentId),hashUnique:uniqueIndex("incident_messages_hash_uq").on(t.contentHash)}));
export const incidentResponses = pgTable("incident_responses", {
 id:uuid("id").defaultRandom().primaryKey(), incidentId:uuid("incident_id").notNull().references(()=>incidents.id,{onDelete:"cascade"}),
 messageId:uuid("message_id").references(()=>incidentMessages.id,{onDelete:"set null"}),
 responderName:varchar("responder_name",{length:180}).notNull(), responseText:text("response_text").notNull(),
 responseDate:timestamp("response_date",{withTimezone:true}).notNull(), responseTime:varchar("response_time",{length:5}).notNull(),
 associationConfidence:varchar("association_confidence",{length:10}).notNull().default("media"),
 associationSource:varchar("association_source",{length:20}).notNull().default("automatic"),
 isUncertain:boolean("is_uncertain").notNull().default(false),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()
},t=>({incidentIdx:index("incident_responses_incident_idx").on(t.incidentId)}));
export const incidentHistory = pgTable("incident_history", {
 id:uuid("id").defaultRandom().primaryKey(), incidentId:uuid("incident_id").notNull().references(()=>incidents.id,{onDelete:"cascade"}),
 actorId:uuid("actor_id").references(()=>profiles.id,{onDelete:"set null"}), action:varchar("action",{length:80}).notNull(),
 previousValue:jsonb("previous_value"), newValue:jsonb("new_value"), notes:text("notes"),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()
},t=>({incidentIdx:index("incident_history_incident_idx").on(t.incidentId)}));

/** Vínculo explícito entre incidencias y estudiantes (un reporte puede agrupar varios). */
export const incidentStudents = pgTable("incident_students", {
 id:uuid("id").defaultRandom().primaryKey(),
 incidentId:uuid("incident_id").notNull().references(()=>incidents.id,{onDelete:"cascade"}),
 studentId:uuid("student_id").notNull().references(()=>students.id,{onDelete:"cascade"}),
 isRequester:boolean("is_requester").notNull().default(true),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()
},t=>({
 incidentStudentUnique:uniqueIndex("incident_students_unique").on(t.incidentId,t.studentId),
 incidentIdx:index("incident_students_incident_idx").on(t.incidentId),
 studentIdx:index("incident_students_student_idx").on(t.studentId),
}));

/** Hitos de tiempo auditables, separados del historial genérico de cambios. */
export const incidentTimeEvents = pgTable("incident_time_events", {
 id:uuid("id").defaultRandom().primaryKey(),
 incidentId:uuid("incident_id").notNull().references(()=>incidents.id,{onDelete:"cascade"}),
 eventType:incidentTimeEventTypeEnum("event_type").notNull(),
 occurredAt:timestamp("occurred_at",{withTimezone:true}).notNull(),
 actorId:uuid("actor_id").references(()=>profiles.id,{onDelete:"set null"}),
 fromStatus:incidentStatus("from_status"), toStatus:incidentStatus("to_status"),
 note:text("note"), metadata:jsonb("metadata"),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()
},t=>({
 incidentTimeIdx:index("incident_time_events_incident_idx").on(t.incidentId,t.occurredAt),
 typeIdx:index("incident_time_events_type_idx").on(t.eventType),
}));

/** Correcciones de un hito o campo, con motivo y actor para auditoría. */
export const incidentCorrections = pgTable("incident_corrections", {
 id:uuid("id").defaultRandom().primaryKey(),
 incidentId:uuid("incident_id").notNull().references(()=>incidents.id,{onDelete:"cascade"}),
 timeEventId:uuid("time_event_id").references(()=>incidentTimeEvents.id,{onDelete:"set null"}),
 field:varchar("field",{length:80}).notNull(), previousValue:jsonb("previous_value"), newValue:jsonb("new_value"),
 reason:text("reason").notNull().default(""), actorId:uuid("actor_id").references(()=>profiles.id,{onDelete:"set null"}),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()
},t=>({
 incidentIdx:index("incident_corrections_incident_idx").on(t.incidentId,t.createdAt),
 eventIdx:index("incident_corrections_event_idx").on(t.timeEventId),
}));

/**
 * V4: diccionario, retroalimentación y versiones. Las tablas sólo existen
 * después de aplicar la migración 0003; el clasificador funciona con seed
 * en memoria mientras tanto. No se aplica DDL automáticamente.
 */
export const classifierConcepts = pgTable("classifier_concepts", {
 id:uuid("id").defaultRandom().primaryKey(), conceptKey:varchar("concept_key",{length:120}).notNull().unique(),
 category:varchar("category",{length:120}).notNull(), name:varchar("name",{length:180}).notNull(),
 description:text("description").notNull(), synonyms:text("synonyms").array().notNull().default([]),
 expressions:text("expressions").array().notNull().default([]), variants:text("variants").array().notNull().default([]),
 abbreviations:text("abbreviations").array().notNull().default([]), related:text("related").array().notNull().default([]),
 negatives:text("negatives").array().notNull().default([]), weight:integer("weight").notNull().default(1),
 priority:integer("priority").notNull().default(1), active:boolean("active").notNull().default(true),
 updatedAt:timestamp("updated_at",{withTimezone:true}).defaultNow().notNull(),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull(),
 version:varchar("version",{length:40}).notNull(), updatedBy:uuid("updated_by").references(()=>profiles.id,{onDelete:"set null"})
},t=>({categoryIdx:index("classifier_concepts_category_idx").on(t.category),activeIdx:index("classifier_concepts_active_idx").on(t.active)}));

export const classifierFeedback = pgTable("classifier_feedback", {
 id:uuid("id").defaultRandom().primaryKey(), candidateId:varchar("candidate_id",{length:96}),
 originalText:text("original_text").notNull(), originalHash:varchar("original_hash",{length:64}).notNull(),
 suggestedCategory:varchar("suggested_category",{length:120}).notNull(), correctedCategory:varchar("corrected_category",{length:120}).notNull(),
 reason:text("reason").notNull().default(""), concepts:jsonb("concepts"), ruleApplied:text("rule_applied"),
 reviewerId:uuid("reviewer_id").references(()=>profiles.id,{onDelete:"set null"}),
 reviewerName:varchar("reviewer_name",{length:180}).notNull().default(""),
 reviewedAt:timestamp("reviewed_at",{withTimezone:true}).defaultNow().notNull(),
 classifierVersion:varchar("classifier_version",{length:40}).notNull(), dictionaryVersion:varchar("dictionary_version",{length:40}).notNull(),
 importId:uuid("import_id").references(()=>imports.id,{onDelete:"set null"})
},t=>({reviewedIdx:index("classifier_feedback_reviewed_idx").on(t.reviewedAt),reviewerIdx:index("classifier_feedback_reviewer_idx").on(t.reviewerId)}));

export const classifierSuggestions = pgTable("classifier_suggestions", {
 id:uuid("id").defaultRandom().primaryKey(), kind:varchar("kind",{length:60}).notNull(),
 conceptKey:varchar("concept_key",{length:120}), title:varchar("title",{length:180}).notNull(),
 payload:jsonb("payload").notNull(), evidenceCount:integer("evidence_count").notNull().default(1),
 status:varchar("status",{length:20}).notNull().default("pendiente"),
 notes:text("notes"), createdBy:uuid("created_by").references(()=>profiles.id,{onDelete:"set null"}),
 resolvedBy:uuid("resolved_by").references(()=>profiles.id,{onDelete:"set null"}),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull(),
 resolvedAt:timestamp("resolved_at",{withTimezone:true})
},t=>({statusIdx:index("classifier_suggestions_status_idx").on(t.status)}));

export const classifierRuleVersions = pgTable("classifier_rule_versions", {
 id:uuid("id").defaultRandom().primaryKey(), version:varchar("version",{length:40}).notNull().unique(),
 snapshot:jsonb("snapshot").notNull(), notes:text("notes"), active:boolean("active").notNull().default(false),
 createdBy:uuid("created_by").references(()=>profiles.id,{onDelete:"set null"}),
 createdAt:timestamp("created_at",{withTimezone:true}).defaultNow().notNull()
});
