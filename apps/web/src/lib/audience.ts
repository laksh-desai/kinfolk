/**
 * Who uses HearthNest (ADR 046). It was specified for a client who maps their own family and sends
 * it to a professional; in practice ATS staff build the trees for their clients. The screens a
 * client would have used to work with their advisor — sending a tree for review, inviting a
 * relative to fill in their own details, linking two people's trees — are built, tested and
 * still answer at their addresses, but nothing on screen leads to them while this is false.
 * Turn it on if the product is ever opened to clients.
 */
export const CLIENT_SELF_SERVICE: boolean = false;
