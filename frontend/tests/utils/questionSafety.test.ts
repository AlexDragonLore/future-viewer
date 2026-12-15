import { describe, expect, it } from 'vitest'
import { assessQuestionLocally, prepareProQuestion } from '@/utils/questionSafety'

describe('personal identifier boundaries', () => {
  it.each(['Как начать длинный проект?', 'Как понять свои истинные желания?', 'Что чувствует Инна?'])(
    'does not treat part of a word in "%s" as a tax ID', question => {
      expect(assessQuestionLocally(question).blocked).toBe(false)
      expect(prepareProQuestion(question)).toBe(question)
    },
  )

  it.each(['ИНН 0000000000', 'мой инн: 000000000000', 'ИНН000000000000', 'уточнить (ИНН)'])(
    'keeps the document check for "%s" including on Pro', question => {
      expect(assessQuestionLocally(question).category).toBe('personal_data')
      expect(assessQuestionLocally(prepareProQuestion(question)).category).toBe('personal_data')
    },
  )
})
