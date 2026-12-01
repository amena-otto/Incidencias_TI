import { analyzeConversation } from "./conversation.js";
import { contextualize } from "./contextualizer.js";
import { detect } from "./detector.js";
import { analyzeScope } from "./scope.js";
import { dictionaryRepository } from "./repository.js";
import { templateRepository } from "./templates.js";
import {
  CLASSIFIER_VERSION,
  type ClassificationOptions,
  type Contextualization,
  type ConversationAnalysis,
  type DetectionResult,
  type DictionarySnapshot,
  type TemplateCatalog,
  type V4Decision,
} from "./types.js";
import type { Msg } from "../../importer/whatsapp.js";

/** Reglas explicables y plantillas: siempre funcionan, sin servicios externos. */
export class RuleBasedClassifier {
  constructor(private readonly dictionary: DictionarySnapshot) {}

  analyze(message: Msg): DetectionResult | null {
    return detect(message.text, this.dictionary);
  }
}

export class ContextualAnalyzer {
  analyze(messages: readonly Msg[], index: number, options: ClassificationOptions): ConversationAnalysis {
    return analyzeConversation(messages, index, {
      staffNames: options.staffNames ?? new Set<string>(),
      tiStaffNames: options.tiStaffNames ?? options.staffNames ?? new Set<string>(),
      windowMinutes: options.windowMinutes ?? 10,
      scanFromIndex: options.scanFromIndex,
      windowStart: options.windowStart,
    });
  }

  write(
    report: Msg,
    conversation: ConversationAnalysis,
    detection: DetectionResult,
    catalog: TemplateCatalog,
  ): Contextualization {
    return contextualize(report, conversation, detection, catalog);
  }
}

/** Orquesta detección por palabras clave, alcance y contextualización por plantillas. */
export class ClassificationDecisionService {
  constructor(
    private readonly dictionaries: { snapshot: () => Promise<DictionarySnapshot> } = dictionaryRepository,
    private readonly templates: { snapshot: () => Promise<TemplateCatalog> } = templateRepository,
  ) {}

  async classify(message: Msg, options: ClassificationOptions = {}): Promise<V4Decision | null> {
    const [dictionary, catalog] = await Promise.all([
      options.dictionary ?? this.dictionaries.snapshot(),
      options.templates ?? this.templates.snapshot(),
    ]);
    const detection = new RuleBasedClassifier(dictionary).analyze(message);
    if (!detection) return null;

    const analyzer = new ContextualAnalyzer();
    const conversation = analyzer.analyze(options.messages ?? [message], options.messageIndex ?? 0, options);
    const scope = analyzeScope(detection, {
      config: options.scope,
      tiAttendance: conversation.tiAttendance,
      tiAttendanceReason: conversation.tiAttendanceReason,
    });
    const contextualization = analyzer.write(message, conversation, detection, catalog);

    return {
      detection,
      scope,
      conversation,
      contextualization,
      version: CLASSIFIER_VERSION,
      dictionaryVersion: dictionary.version,
      templatesVersion: catalog.version,
    };
  }
}
