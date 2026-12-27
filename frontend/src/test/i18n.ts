import { i18n } from '@lingui/core'

// Every test speaks English, the language the code is written in, so a test
// can find a button by the words the component says. A test about another
// language loads and activates it itself. Outside a build each message still
// carries its English words, so an empty catalog is enough here.
i18n.load('en', {})
i18n.activate('en')
