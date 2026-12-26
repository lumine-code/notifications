exports.generateException = function generateException() {
  try {
    // eslint-disable-next-line no-undef -- intentional ReferenceError for the test
    return a + 1;
  } catch (error) {
    const message = error.toString() + " in " + process.env.LUMINE_HOME + "/somewhere";
    return window.onerror.call(window, message, "/dev/null", 2, 3, error);
  }
};

// A test can override the default response without losing earlier requests.
exports.generateFakeFetchResponses = function generateFakeFetchResponses(mocks, options = {}) {
  const reply = async () => {
    if (options.issuesErrorResponse != null) throw options.issuesErrorResponse;
    return { ok: true, json: async () => options.issuesResponse ?? { items: [] } };
  };
  if (window.fetch.mock) {
    window.fetch.mock.mockImplementation(reply);
    return window.fetch;
  }
  return mocks.method(window, "fetch", reply);
};
