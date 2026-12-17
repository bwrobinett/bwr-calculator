// Evaluate locally, away from the UI thread.
importScripts('./math.js')
// Match Math.js's US customary cup (8 US fluid ounces) before defining aliases.
math.createUnit({
  tablespoon: {definition: '0.5 floz', aliases: ['tablespoons']},
  teaspoon: {definition: math.unit(1 / 6, 'floz'), aliases: ['teaspoons']},
}, {override: true})

math.createUnit({
  // ========================================
  // LENGTH

  lightyear: {
    definition: '9.4605284e15 m',
    aliases: ['lightyears'],
  },
  parsec: {
    definition: '3.08568025e16 m',
    aliases: ['parsecs'],
  },

  // ========================================
  // VOLUME

  tbsp: {
    definition: '1 tablespoon',
    aliases: ['tbl'],
  },
  tsp: {
    definition: '1 teaspoon',
  },

  // ========================================
  // TIME

  yr: {
    definition: '1 year',
    aliases: ['yrs'],
  },
  score: {
    definition: '20 years',
  },

  // ========================================
  // MASS/WEIGHT

  pound: {
    definition: '1 lb',
    aliases: ['pounds'],
  },

  // ========================================
  // SPEED

  mph: {
    definition: '1 mi/hr',
  },
  kph: {
    definition: '1 km/hr',
  },
})

function evaluate(expression, snapshot) {
  const source = expression.replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-').replaceAll('π',' pi ')
  const scope = new Map()
  const definitions = new Map()
  if (snapshot) {
    const {values, functions} = JSON.parse(snapshot, math.reviver)
    for (const [key,value] of values) scope.set(key,value)
    for (const [key,rule] of functions) {
      math.evaluate(rule,scope)
      definitions.set(key,rule)
    }
  }
  const node = math.parse(source)
  node.traverse(part => {
    if (part.isBlockNode || part.isObjectNode || part.isAccessorNode && part.index.dotNotation)
      throw Error('Enter one expression at a time')
  })
  const value = node.evaluate(scope)
  const isFunction = typeof value === 'function'
  if (isFunction && !node.isFunctionAssignmentNode) throw Error('Enter arguments in parentheses')
  if (value === undefined) throw Error('Enter an expression')
  if (isFunction) definitions.set(node.name,source)
  else scope.set('ans',value)
  const answer = isFunction ? source : math.format(value,{precision:14})
  if (answer.length>5000) throw Error('Result too long')
  const values = [...scope].filter(([,v]) => typeof v !== 'function')
  const functions = [...definitions].filter(([k]) => typeof scope.get(k) === 'function')
  const state = JSON.stringify({values,functions},math.replacer)
  if (state.length>250000) throw Error('Too much saved data. Clear variables first.')
  return {answer,state}
}
onmessage = ({data:{id,source,snapshot,inspect}}) => {
  try {
    if (inspect) {
      const {values,functions} = snapshot ? JSON.parse(snapshot,math.reviver) : {values:[],functions:[]}
      postMessage({id,values:values.map(([name,value])=>[name,math.format(value,{precision:14})]),functions})
    } else postMessage({id,...evaluate(source,snapshot)})
  }
  catch(e) { postMessage({id,error:e.message || 'Check your expression'}) }
}
